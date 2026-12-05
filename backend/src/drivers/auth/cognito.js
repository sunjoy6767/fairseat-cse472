// Cognito auth (AWS phase) — STUB.
//
// TODO(aws-phase): verify Cognito ID/access tokens with aws-jwt-verify:
//
//   npm install aws-jwt-verify -w backend
//
//   import { CognitoJwtVerifier } from 'aws-jwt-verify';
//   const verifier = CognitoJwtVerifier.create({
//     userPoolId: config.cognito.userPoolId,   // COGNITO_USER_POOL_ID
//     clientId: config.cognito.clientId,       // COGNITO_CLIENT_ID
//     tokenUse: 'id',
//   });
//   async verify(token) {
//     const payload = await verifier.verify(token);   // throws if invalid/expired
//     return { studentId: payload['custom:studentId'] ?? payload['cognito:username'], name: payload.name };
//   }
//
// Login itself then happens in the Cognito Hosted UI (or via the Amplify Auth
// library in the frontend); POST /api/auth/login is not used in this mode.

import { HttpError } from '../../lib/errors.js';

export function createCognitoAuth(config) {
  const notReady = () =>
    new HttpError(501, 'cognito_not_implemented', 'AUTH_MODE=cognito is not implemented yet. Use AUTH_MODE=local until the AWS phase.');

  if (!config.cognito.userPoolId || !config.cognito.clientId) {
    console.warn('[auth] AUTH_MODE=cognito but COGNITO_USER_POOL_ID / COGNITO_CLIENT_ID are not set.');
  }

  return {
    name: 'cognito',
    async login() {
      throw new HttpError(400, 'use_cognito_login', 'Sign in through Amazon Cognito when AUTH_MODE=cognito.');
    },
    async verify() {
      throw notReady();
    },
  };
}
