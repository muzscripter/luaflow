export { AccountErasureService, type EraseAccountInput } from './account-erasure.service.js';
export type { GrantedConnectionRevoker } from './account-erasure.service.js';
export {
  IdentityService,
  type IdentityServiceOptions,
  type AuthenticatedSession,
  type IssuedSession,
  type PendingMfa,
  type SignupGate,
} from './identity.service.js';
export { toUserDto } from './mappers.js';
export type { Clock } from './clock.js';
export {
  AccountEmailService,
  type AccountEmailOptions,
  type AccountNotifier,
  type VerificationSendResult,
} from './account-email.service.js';
export {
  MfaService,
  type MfaServiceOptions,
  type SecondFactor,
  type SecondFactorMethod,
  type TotpEnrollment,
} from './mfa.service.js';
export {
  SocialSignInService,
  SocialSignInError,
  RETIRED_PROVIDERS,
  type SocialResult,
  type SocialSignInOptions,
} from './social.service.js';
export {
  OidcError,
  RobloxSignIn,
  type ExternalProfile,
  type IdentityProviderPort,
  type OidcClientOptions,
} from './oidc.js';
export {
  type NewDeviceAlertOptions,
  type NewSignInNotice,
  type NewSignInNotifier,
} from './new-device.js';
export { describeDevice, networkOf, signInFingerprint } from './sign-in-device.js';
