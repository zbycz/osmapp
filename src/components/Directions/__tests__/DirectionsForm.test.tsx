import React from 'react';
import { act, fireEvent, render } from '@testing-library/react';
import { DirectionsContext } from '../DirectionsContext';
import { DirectionsForm } from '../DirectionsForm';
import { fetchJson } from '../../../services/fetch';

const mockSubmit = jest.fn();
const mockSetPoints = jest.fn();
const mockStars = [];
const mockShop = { type: 'coords', coords: { center: [1, 2], label: 'Shop' } };
jest.mock('maplibre-gl', () => ({}));
jest.mock('../../SearchBox/utils', () => ({}));
jest.mock('../../SearchBox/options/coords', () => ({}));
jest.mock('../../SearchBox/options/stars', () => ({
  getStarsOptions: () => [],
}));
jest.mock('../../utils/icons/PoiIcon', () => ({}));
jest.mock('../../utils/userSettings/UserSettingsContext', () => ({}));
jest.mock('../../../services/getPoiClass', () => ({}));
jest.mock('../../../services/helpers', () => ({}));
jest.mock('../../../services/fetch', () => ({
  abortFetch: jest.fn(),
  fetchJson: jest.fn(),
}));
jest.mock('../../utils/MapStateContext', () => ({
  useMapStateContext: () => ({ view: ['12', 2, 1], mapClickOverrideRef: {} }),
}));
jest.mock('../../utils/StarsContext', () => ({
  useStarsContext: () => ({ stars: mockStars }),
}));
jest.mock('../../utils/SnackbarContext', () => ({
  useSnackbar: () => ({}),
}));
jest.mock('../useGetOnSubmit', () => ({
  useReactToUrl: jest.fn(),
  useGetOnSubmitFactory: () => mockSubmit,
  useUpdatePoint: () => (_index, option) => [option, mockShop],
}));
jest.mock('../ModeToggler', () => ({ ModeToggler: () => null }));
jest.mock('../Result', () => ({ StyledPaper: 'div' }));
jest.mock('../helpers', () => ({ CloseButton: () => null }));
jest.mock('../../SearchBox/renderOptionFactory', () => ({
  renderOptionFactory: () => () => null,
}));
jest.mock('../../../services/intl', () => ({
  intl: { lang: 'en' },
  t: (key) => key,
}));

const search = () => {
  const { getAllByRole, getByText } = render(
    <DirectionsContext.Provider
      value={
        {
          points: [null, mockShop],
          setPoints: mockSetPoints,
          mode: 'car',
        } as any
      }
    >
      <DirectionsForm setResult={jest.fn()} hideForm={false} />
    </DirectionsContext.Provider>,
  );
  const input = getAllByRole('combobox')[0];
  fireEvent.focus(input);
  return {
    type: (value: string) => fireEvent.change(input, { target: { value } }),
    submit: () => {
      fireEvent.blur(input);
      fireEvent.click(getByText('directions.get_directions'));
    },
  };
};

const finishSearch = async () =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(400);
  });

describe('submitting a directions address', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    (fetchJson as jest.Mock).mockImplementation(async (url) => {
      const name = new URL(url).searchParams.get('q');
      return { features: name === 'Missing' ? [] : [{ properties: { name } }] };
    });
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it.each([false, true])(
    'waits for the current query (previous results: %s)',
    async (previous) => {
      const { type, submit } = search();
      if (previous) {
        type('Old');
        await finishSearch();
      }
      type('Current');
      submit();
      expect(mockSetPoints).not.toHaveBeenCalled();
      expect(mockSubmit).not.toHaveBeenCalled();
      await finishSearch();
      expect(mockSubmit).toHaveBeenCalledTimes(1);
      expect(mockSubmit.mock.calls[0][0][0].geocoder.properties.name).toBe(
        'Current',
      );
    },
  );

  it('submits once after two pending inputs resolve', async () => {
    const { getAllByRole, getByText } = render(
      <DirectionsContext.Provider
        value={
          {
            points: [null, mockShop],
            setPoints: mockSetPoints,
            mode: 'car',
          } as any
        }
      >
        <DirectionsForm setResult={jest.fn()} hideForm={false} />
      </DirectionsContext.Provider>,
    );
    const inputs = getAllByRole('combobox');
    fireEvent.change(inputs[0], { target: { value: 'Current' } });
    fireEvent.change(inputs[1], { target: { value: 'Destination' } });
    fireEvent.click(getByText('directions.get_directions'));
    expect(mockSubmit).not.toHaveBeenCalled();
    await finishSearch();
    expect(mockSubmit).toHaveBeenCalledTimes(1);
    expect(mockSubmit.mock.calls[0][0]).toHaveLength(2);
    expect(
      mockSubmit.mock.calls[0][0].some((point) => point.type === 'geocoder'),
    ).toBe(true);
    expect(
      mockSubmit.mock.calls[0][0].some((point) => point.type === 'coords'),
    ).toBe(true);
  });

  it('cancels a pending submission when the user edits the query', async () => {
    const { type, submit } = search();
    type('First');
    submit();
    type('Edited');
    await finishSearch();
    expect(mockSubmit).not.toHaveBeenCalled();
  });

  it('does not route or remove a point when there are no matches', async () => {
    const { type, submit } = search();
    type('Missing');
    await finishSearch();
    submit();
    expect(mockSetPoints).not.toHaveBeenCalled();
    expect(mockSubmit).not.toHaveBeenCalled();
  });
});
