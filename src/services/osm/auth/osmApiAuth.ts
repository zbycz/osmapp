// TODO move this file to ./auth folder
import escape from 'lodash/escape';
import { Feature, FeatureTags, LonLat, OsmId, SuccessInfo } from '../../types';
import { getApiId, getFullOsmappLink, getUrlOsmId } from '../../helpers';
import { join } from '../../../utils';
import { clearFetchCache } from '../../fetchCache';
import { getLabel } from '../../../helpers/featureLabel';
import { OSM_WEBSITE } from '../consts';
import { getDiffXml } from './getDIffXml';
import { SingleDocXmljs } from './xmlTypes';
import { xmljsBuildOsm } from './xmlHelpers';
import * as api from './api';
import { getFirstExistingId } from '../getFirstExistingId';
import {
  DataItem,
  Members,
} from '../../../components/FeaturePanel/EditDialog/context/types';

const MAX_TAG_VALUE_LENGTH = 255;

const sanitizeLayerValue = (layer: string) =>
  /^https?:\/\//i.test(layer) ? layer.split(/[?#]/)[0] : layer;

const formatActiveLayers = (activeLayers?: string[]) => {
  const sanitized = Array.from(
    new Set(
      (activeLayers ?? [])
        .map((layer) => sanitizeLayerValue(layer.trim()))
        .filter(Boolean),
    ),
  );

  const result: string[] = [];
  let length = 0;
  for (const entry of sanitized) {
    const addedLength = result.length ? entry.length + 1 : entry.length;
    if (length + addedLength > MAX_TAG_VALUE_LENGTH) {
      if (!result.length) {
        return entry.slice(0, MAX_TAG_VALUE_LENGTH);
      }
      break;
    }
    result.push(entry);
    length += addedLength;
  }
  return result.join(';');
};

type ChangesetXmlOptions = {
  changesetComment: string;
  feature: Feature;
  activeLayers?: string[];
};

export const getChangesetXml = ({
  changesetComment,
  feature,
  activeLayers,
}: ChangesetXmlOptions) => {
  const imageryUsed = formatActiveLayers(activeLayers);
  const tags = [
    ['created_by', `OsmAPP ${process.env.osmappVersion}`],
    ['comment', changesetComment],
    ['submitted_from', getFullOsmappLink(feature)],
    ...(imageryUsed ? [['imagery_used', imageryUsed]] : []),
    // ...(needsReview ? [['review_requested', 'yes']] : []),
  ];
  return `<osm>
      <changeset>
        ${tags.map(([k, v]) => `<tag k='${k}' v='${escape(v)}' />`).join('')}
      </changeset>
    </osm>`;
};

const getChangesetComment = (
  comment: string,
  toBeDeleted: boolean,
  original: Feature,
) => {
  const undelete = original.deleted;
  const action = undelete ? 'Undeleted' : toBeDeleted ? 'Deleted' : 'Edited';
  const name = getLabel(original) || getUrlOsmId(original.osmMeta);
  const description = `${action} ${name}`;
  return join(comment, ' • ', `${description} #osmapp`);
};

const getXmlTags = (newTags: FeatureTags) =>
  Object.entries(newTags)
    .filter(([k, v]) => k && v)
    .map(([k, v]) => ({ $: { k, v } }));

const getXmlMembers = (members: Members) =>
  members?.map(({ shortId, role }) => {
    const osmId = getApiId(shortId);
    return {
      $: { type: osmId.type, ref: `${osmId.id}`, role },
    };
  });

export const updateItemXml = (
  item: SingleDocXmljs,
  apiId: OsmId,
  changesetId: string,
  tags: FeatureTags,
  toBeDeleted: boolean,
  members?: Members,
  nodeLonLat?: LonLat,
) => {
  item[apiId.type][0].$.changeset = changesetId;
  if (!toBeDeleted) {
    item[apiId.type][0].tag = getXmlTags(tags);
    item[apiId.type][0].member = getXmlMembers(members);
    if (nodeLonLat) {
      item[apiId.type][0].$.lon = `${nodeLonLat[0]}`;
      item[apiId.type][0].$.lat = `${nodeLonLat[1]}`;
    }
  }
  return xmljsBuildOsm(item);
};

const isClimbingChange = (change: DataItem) =>
  Object.fromEntries(change.tagsEntries).climbing;

const getCommentMulti = (
  original: Feature,
  comment: string,
  changes: DataItem[],
) => {
  const suffix = changes.some(isClimbingChange) ? ' #climbing' : '';

  // TODO find topmost parent in changes and use its name
  // eg. survey • Edited Roviště (5 items) #osmapp #climbing

  if (original.point) {
    // adding a new node or relation
    const typeTag = changes[0].tagsEntries[0]?.join('=') ?? 'item with no tags';
    const name = Object.fromEntries(changes[0].tagsEntries).name ?? '';
    const label = join(typeTag, ' ', name);
    return join(comment, ' • ', `Added ${label} #osmapp${suffix}`);
  }

  const toBeDeleted = changes.length === 1 && changes[0].toBeDeleted;
  const changesetComment = getChangesetComment(comment, toBeDeleted, original);
  return `${changesetComment}${suffix}`;
};

export const saveChanges = async (
  original: Feature,
  comment: string,
  changes: DataItem[],
  activeLayers?: string[],
): Promise<SuccessInfo> => {
  if (!changes.length) {
    throw new Error('No changes submitted.');
  }

  const changesetComment = getCommentMulti(original, comment, changes);
  const changesetXml = getChangesetXml({
    changesetComment,
    feature: original,
    activeLayers,
  });
  const changesetId = await api.putChangeset(changesetXml);

  const diffXml = getDiffXml(changes, changesetId);
  const diffResult = await api.uploadDiff(changesetId, diffXml);
  const firstId = getFirstExistingId(diffResult, changes);

  await api.putChangesetClose(changesetId);

  // TODO invalidate all changed also in server (?)
  clearFetchCache();

  return {
    type: 'edit',
    text: changesetComment,
    url: `${OSM_WEBSITE}/changeset/${changesetId}`,
    redirect: `/${getUrlOsmId(firstId)}`,
  };
};
