/**
 * Texts of the legal notices dialog. Deliberately English only, like the
 * license texts themselves. Only the privacy statement is translated (in the
 * locale files), marked as machine-translated.
 */
export const LEGAL = {
  legalTitle: "Licenses & privacy",
  legalDescription: "License, privacy and the open-source software WorkTime is built with.",
  legalTabLicense: "License",
  legalTabPrivacy: "Privacy",
  legalTabThirdParty: "Third-party software",
  legalLicenseIntro: "WorkTime is open-source software under the MIT License:",
  thirdPartyIntro:
    "WorkTime is built with the following open-source software. Expand an entry to read its license.",
  thirdPartyBundled: "Included in the app",
  thirdPartyTools: "Used to build, check and test the app",
  thirdPartyHosting:
    "The Docker image serves the app with nginx (BSD-2-Clause license) on Alpine Linux; their license files are part of the image. The app is built with Node.js and npm.",
  licensesLoading: "Loading…",
  licensesFailed: "The license list could not be loaded.",
  licenseNoText: "This package comes without a license file; see its homepage.",
  disclaimerTitle: "Not legally binding.",
  disclaimer:
    "All figures, including the tax and social security calculations, are rough estimates without any guarantee of accuracy or completeness. They are not tax, legal or financial advice. WorkTime is just a playful visualization tool. All data stays in this browser.",
} as const;
