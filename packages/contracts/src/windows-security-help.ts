/**
 * Help for an installer that Windows Security blocks. One source for the docs page, the install
 * options in the app and the setup tools, so the steps never drift apart.
 */
export const WINDOWS_SECURITY_HELP = {
  title: 'Blocked by Windows Security?',
  intro: 'This can be a false positive. Keep Windows Security turned on.',
  steps: [
    'Open Protection history in Windows Security and note the detection name.',
    'Update security definitions, then retry the official download.',
    'Still blocked? Stop and contact shipLua support with the detection name.',
  ],
} as const;

/** The same help as one paragraph, for places that show plain text. */
export const WINDOWS_SECURITY_HELP_TEXT = [
  WINDOWS_SECURITY_HELP.title,
  WINDOWS_SECURITY_HELP.intro,
  ...WINDOWS_SECURITY_HELP.steps.map((step, index) => `${index + 1}. ${step}`),
].join(' ');
