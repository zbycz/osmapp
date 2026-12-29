import { MapClickOverride, useMapStateContext } from '../utils/MapStateContext';
import { useStarsContext } from '../utils/StarsContext';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { abortFetch } from '../../services/fetch';
import {
  fetchGeocoderOptions,
  GeocoderAborted,
  GeocoderDebounced,
  useInputValueState,
} from '../SearchBox/options/geocoder';
import { getStarsOptions } from '../SearchBox/options/stars';
import styled from '@emotion/styled';
import {
  Autocomplete,
  InputAdornment,
  TextField,
  Tooltip,
  useTheme,
} from '@mui/material';
import { renderOptionFactory } from '../SearchBox/renderOptionFactory';
import { Option } from '../SearchBox/types';
import { getOptionLabel } from '../SearchBox/getOptionLabel';
import { getDirectionsCoordsOption } from '../SearchBox/options/coords';
import { LonLat } from '../../services/types';
import { mapIdlePromise } from '../../services/mapStorage';
import maplibregl, { LngLatLike, PointLike } from 'maplibre-gl';
import ReactDOMServer from 'react-dom/server';
import { AlphabeticalMarker } from './TextMarker';
import MyLocationIcon from '@mui/icons-material/MyLocation';
import { DotLoader, useIsClient } from '../helpers';
import { useSnackbar } from '../utils/SnackbarContext';
import { useGetOnSubmitFactory, useUpdatePoint } from './useGetOnSubmit';
import { useDirectionsContext } from './DirectionsContext';
import { removeElementOnIndex } from '../FeaturePanel/Climbing/utils/array';

const DotLoaderContainer = styled.div`
  font-size: 16px;
  right: 6px;
  top: -4px;
  position: relative;
`;

const StyledTextField = styled(TextField)`
  input::placeholder {
    font-size: 0.9rem;
  }
`;

const DirectionsInput = ({
  params,
  setInputValue,
  autocompleteRef,
  label,
  onFocus,
  onBlur,
  pointIndex,
  onOptionChange,
}) => {
  const [isLoading, setIsLoading] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const { InputLabelProps, InputProps, ...restParams } = params;
  const isClient = useIsClient();
  const { showToast } = useSnackbar();
  const theme = useTheme();

  useEffect(() => {
    // @ts-ignore
    params.InputProps.ref(autocompleteRef.current);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const onChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setInputValue(e.target.value);
  };
  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    onFocus();
    e.target.select();
    setIsFocused(true);
  };
  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    onBlur(e);
    setIsFocused(false);
  };

  function handleSuccess(position) {
    const latitude = position.coords.latitude;
    const longitude = position.coords.longitude;

    onOptionChange(
      null,
      getDirectionsCoordsOption([longitude, latitude], 'My location'),
    );
    setIsLoading(false);
  }
  const handleError = (_error) => {
    setIsLoading(false);
    showToast("Sorry, we couldn't find your location", 'error');
  };

  const handleGetMyPosition = () => {
    setIsLoading(true);
    navigator.geolocation.getCurrentPosition(handleSuccess, handleError, {
      timeout: 10000,
    });
  };

  return (
    <StyledTextField
      {...restParams} // eslint-disable-line react/jsx-props-no-spreading
      variant="outlined"
      size="small"
      fullWidth
      InputProps={{
        startAdornment: (
          <InputAdornment
            position="start"
            sx={{ position: 'relative', top: 5, left: 5 }}
          >
            <AlphabeticalMarker hasPin={false} index={pointIndex} height={32} />
          </InputAdornment>
        ),
        endAdornment:
          isClient && isFocused && navigator?.geolocation ? (
            isLoading ? (
              <DotLoaderContainer>
                <DotLoader />
              </DotLoaderContainer>
            ) : (
              <Tooltip title="Get my location">
                <MyLocationIcon
                  color="secondary"
                  sx={{ cursor: 'pointer' }}
                  onClick={handleGetMyPosition}
                />
              </Tooltip>
            )
          ) : undefined,
        style: { paddingRight: 12 },
      }}
      placeholder={label}
      onChange={onChange}
      onFocus={handleFocus}
      onBlur={handleBlur}
    />
  );
};

// TODO: merge with useGetOptions
const directionDebounceTimers = new Map<
  number,
  ReturnType<typeof setTimeout>
>();

const debounceDirectionsSearch = (pointIndex: number) =>
  new Promise<void>((resolve) => {
    const previous = directionDebounceTimers.get(pointIndex);
    if (previous) clearTimeout(previous);
    directionDebounceTimers.set(
      pointIndex,
      setTimeout(() => {
        directionDebounceTimers.delete(pointIndex);
        resolve();
      }, 400),
    );
  });

const useOptions = (
  inputValue: string,
  valueRef: React.MutableRefObject<string>,
  pointIndex: number,
) => {
  const { view } = useMapStateContext();
  const { stars } = useStarsContext();
  const [options, setOptions] = useState<Option[]>([]);
  const [optionsReady, setOptionsReady] = useState(false);
  const requestId = useRef(0);

  useEffect(() => {
    const currentRequest = ++requestId.current;
    (async () => {
      try {
        const abortQueue = `directions-${pointIndex}`;
        abortFetch(abortQueue);

        setOptionsReady(false);
        if (inputValue === '') {
          setOptions(getStarsOptions(stars, inputValue));
          setOptionsReady(true);
          return;
        }

        setOptions([]);
        await debounceDirectionsSearch(pointIndex);
        const geocoderOptions = await fetchGeocoderOptions(
          inputValue,
          view,
          abortQueue,
        );

        if (
          currentRequest !== requestId.current ||
          inputValue !== valueRef.current
        ) {
          return; // This blocks rendering of old result, when user already changed input
        }

        setOptions(geocoderOptions);
        setOptionsReady(true);
      } catch (e) {
        if (e instanceof GeocoderDebounced || e instanceof GeocoderAborted) {
          return;
        }
        throw e;
      }
    })();
  }, [inputValue, stars, pointIndex]); // eslint-disable-line react-hooks/exhaustive-deps

  return { options, optionsReady };
};
const Row = styled.div`
  width: 100%;
`;

const useInputMapClickOverride = (
  pointIndex: number,
  setInputValue: (value: string) => void,
  selectedOptionInputValue: React.MutableRefObject<string | null>,
) => {
  const { mapClickOverrideRef } = useMapStateContext();
  const previousBehaviourRef = useRef<MapClickOverride>();
  const updatePoint = useUpdatePoint();

  const mapClickCallback = (coords: LonLat, label: string) => {
    updatePoint(pointIndex, getDirectionsCoordsOption(coords, label));
    setInputValue(label);
    selectedOptionInputValue.current = label;

    mapClickOverrideRef.current = previousBehaviourRef.current;
  };

  const onInputFocus = () => {
    previousBehaviourRef.current = mapClickOverrideRef.current;
    mapClickOverrideRef.current = mapClickCallback;
  };

  const onInputBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    if ((e.relatedTarget as any)?.className !== 'maplibregl-canvas') {
      mapClickOverrideRef.current = previousBehaviourRef.current;
    }
  };

  return { onInputFocus, onInputBlur };
};

type Props = {
  pendingInputs: Map<number, () => void>;
  onPendingResolved: (points: Option[] | null) => void;
  label: string;
  value: Option;
  pointIndex: number;
};

// TODO refactor this - extract member functions
// eslint-disable-next-line max-lines-per-function
export const DirectionsAutocomplete = ({
  label,
  value,
  pointIndex,
  pendingInputs,
  onPendingResolved,
}: Props) => {
  const autocompleteRef = useRef();
  const { inputValue, valueRef, setInputValue } = useInputValueState();
  const selectedOptionInputValue = useRef<string | null>(null);
  const updatePoint = useUpdatePoint();

  const ALPHABETICAL_MARKER = useMemo(() => {
    let svgElement;
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      svgElement = document.createElement('div');
      svgElement.innerHTML = ReactDOMServer.renderToStaticMarkup(
        <AlphabeticalMarker index={pointIndex} hasShadow width={27} />,
      );
    } else svgElement = undefined;

    return {
      color: 'salmon',
      draggable: true,
      element: svgElement,
      offset: [0, -10] as PointLike,
    };
  }, [pointIndex]);

  const markerRef = useRef<maplibregl.Marker>();
  const { points, mode, setResult, setLoading, setPoints } =
    useDirectionsContext();
  const submitFactory = useGetOnSubmitFactory(setResult, setLoading);

  useEffect(() => {
    if (value?.type === 'coords') {
      // in SSR could be executed before map is loaded
      mapIdlePromise.then((map) => {
        markerRef.current = new maplibregl.Marker(ALPHABETICAL_MARKER)
          .setLngLat(value.coords.center as LngLatLike)
          .addTo(map);
      });
    }
    return () => {
      markerRef.current?.remove();
    };
  }, [ALPHABETICAL_MARKER, value]);

  const handleUpdate = useCallback(
    (coordsOption: Option, submit = true) => {
      const newPoints = updatePoint(pointIndex, coordsOption);
      if (submit) {
        submitFactory(newPoints, mode);
      }
      return newPoints;
    },
    [mode, pointIndex, submitFactory, updatePoint],
  );

  const onDragEnd = () => {
    const lngLat = markerRef.current?.getLngLat();
    if (lngLat) {
      const coordsOption = getDirectionsCoordsOption([lngLat.lng, lngLat.lat]);
      handleUpdate(coordsOption);
    }
  };

  markerRef.current?.on('dragend', onDragEnd);

  const { options, optionsReady } = useOptions(
    inputValue,
    valueRef,
    pointIndex,
  );

  const [requestedInput, setRequestedInput] = useState<string | null>(null);

  const onChange = useCallback(
    (_: unknown, option: Option) => {
      console.log('selected', option); // eslint-disable-line no-console
      const isPendingSubmission = requestedInput !== null;
      pendingInputs.delete(pointIndex);
      setInputValue(getOptionLabel(option));
      selectedOptionInputValue.current = getOptionLabel(option);
      const newPoints = handleUpdate(option, !isPendingSubmission);
      if (isPendingSubmission) {
        onPendingResolved(newPoints);
      }
    },
    [
      requestedInput,
      pendingInputs,
      pointIndex,
      setInputValue,
      handleUpdate,
      onPendingResolved,
    ],
  );

  const { onInputFocus, onInputBlur } = useInputMapClickOverride(
    pointIndex,
    setInputValue,
    selectedOptionInputValue,
  );

  // A tap on Get directions blurs the input before the button receives its click.
  useEffect(() => {
    if (!inputValue || selectedOptionInputValue.current === inputValue) {
      return;
    }
    pendingInputs.set(pointIndex, () => setRequestedInput(inputValue));
    return () => {
      pendingInputs.delete(pointIndex);
    };
  }, [inputValue, pendingInputs, pointIndex, value]);

  useEffect(() => {
    if (requestedInput === null) {
      return;
    }
    if (requestedInput !== inputValue || !pendingInputs.has(pointIndex)) {
      setRequestedInput(null);
    } else if (optionsReady) {
      setRequestedInput(null);
      if (options.length) {
        onChange(null, options[0]);
      } else {
        pendingInputs.delete(pointIndex);
        onPendingResolved(null);
      }
    }
  }, [
    requestedInput,
    inputValue,
    options,
    optionsReady,
    onChange,
    onPendingResolved,
    pendingInputs,
    pointIndex,
  ]);

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    onInputBlur(e);

    if (selectedOptionInputValue.current !== inputValue) {
      if (options.length > 0 && inputValue) {
        onChange(null, options[0]);
      } else if (!inputValue && points) {
        setPoints(removeElementOnIndex(points, pointIndex));
      }
    }
  };

  // react to external value changes
  useEffect(() => {
    if (getOptionLabel(value) !== selectedOptionInputValue.current) {
      setInputValue(getOptionLabel(value));
      selectedOptionInputValue.current = getOptionLabel(value);
    }
  }, [setInputValue, value]);

  return (
    <Row ref={autocompleteRef}>
      <Autocomplete
        inputValue={inputValue}
        options={options}
        value={null}
        filterOptions={(x) => x}
        getOptionLabel={getOptionLabel}
        getOptionKey={(option) => JSON.stringify(option)}
        getOptionDisabled={(option) => option.type === 'loader'}
        onChange={onChange}
        autoComplete
        noOptionsText=""
        disableClearable
        autoHighlight
        clearOnEscape
        renderInput={(params) => (
          <DirectionsInput
            params={params}
            setInputValue={setInputValue}
            autocompleteRef={autocompleteRef}
            label={label}
            onFocus={onInputFocus}
            onBlur={handleBlur}
            pointIndex={pointIndex}
            onOptionChange={onChange}
          />
        )}
        renderOption={renderOptionFactory(inputValue)}
      />
    </Row>
  );
};
