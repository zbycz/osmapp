import { getChangesetXml } from '../osmApiAuth';
import { Feature } from '../../../types';

const feature = {
  osmMeta: { type: 'node', id: 123 },
} as Feature;

const getTagValue = (xml: string, key: string) =>
  xml.match(new RegExp(`<tag k='${key}' v='([^']*)' />`))?.[1];

describe('getChangesetXml', () => {
  it('omits imagery_used when activeLayers is missing or empty', () => {
    const withoutLayers = getChangesetXml({
      changesetComment: 'Edited cafe #osmapp',
      feature,
    });
    const withEmptyLayers = getChangesetXml({
      changesetComment: 'Edited cafe #osmapp',
      feature,
      activeLayers: ['', '   '],
    });

    expect(getTagValue(withoutLayers, 'imagery_used')).toBeUndefined();
    expect(getTagValue(withEmptyLayers, 'imagery_used')).toBeUndefined();
  });

  it('joins, trims, and deduplicates built-in active layers', () => {
    const xml = getChangesetXml({
      changesetComment: 'Edited cafe #osmapp',
      feature,
      activeLayers: ['basic', ' indoor ', 'basic', 'climbing'],
    });

    expect(getTagValue(xml, 'imagery_used')).toBe('basic;indoor;climbing');
  });

  it('strips query strings and fragments from custom HTTP(S) layer URLs', () => {
    const xml = getChangesetXml({
      changesetComment: 'Edited cafe #osmapp',
      feature,
      activeLayers: [
        'https://tiles.example.com/{z}/{x}/{y}.png?apikey=secret#frag',
        'indoor',
      ],
    });

    expect(getTagValue(xml, 'imagery_used')).toBe(
      'https://tiles.example.com/{z}/{x}/{y}.png;indoor',
    );
  });

  it('caps imagery_used at 255 characters without splitting subsequent entries', () => {
    const first = `https://tiles.example.com/${'a'.repeat(180)}/{z}/{x}/{y}.png`;
    const second = `https://tiles.example.com/${'b'.repeat(80)}/{z}/{x}/{y}.png`;
    const xml = getChangesetXml({
      changesetComment: 'Edited cafe #osmapp',
      feature,
      activeLayers: [first, second],
    });

    expect(getTagValue(xml, 'imagery_used')).toBe(first);

    const singleOversized = `https://tiles.example.com/${'x'.repeat(280)}.png`;
    const singleXml = getChangesetXml({
      changesetComment: 'Edited cafe #osmapp',
      feature,
      activeLayers: [singleOversized],
    });

    expect(getTagValue(singleXml, 'imagery_used')).toHaveLength(255);
  });
});
