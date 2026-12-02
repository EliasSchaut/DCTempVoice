/** Discord's maximum channel name length. */
export const MAX_CHANNEL_NAME_LENGTH = 100;

export interface NameVariables {
  n: number;
  activity?: string;
}

/**
 * Renders a channel name template. Supported placeholders: `{n}` (channel number) and
 * `{activity}` (activity name). Whitespace is normalised and the result is truncated to
 * Discord's limit; an empty result falls back to the channel number.
 */
export function formatChannelName(template: string, vars: NameVariables): string {
  const rendered = template
    .replaceAll('{n}', String(vars.n))
    .replaceAll('{activity}', vars.activity ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  const name = rendered.length > 0 ? rendered : String(vars.n);
  return truncate(name, MAX_CHANNEL_NAME_LENGTH).trimEnd();
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** Truncates to at most `max` code points without splitting a grapheme (e.g. a composed emoji). */
function truncate(value: string, max: number): string {
  let result = '';
  let length = 0;
  for (const { segment } of graphemes.segment(value)) {
    const segmentLength = Array.from(segment).length;
    if (length + segmentLength > max) break;
    result += segment;
    length += segmentLength;
  }
  return result;
}

/** Picks the right template depending on whether an activity is active. */
export function channelNameFor(
  templates: { nameTemplate: string; activityNameTemplate: string },
  number: number,
  activity: string | null,
): string {
  return activity === null
    ? formatChannelName(templates.nameTemplate, { n: number })
    : formatChannelName(templates.activityNameTemplate, { n: number, activity });
}
