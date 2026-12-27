// Fetches the secret of the dispatcher (apps/code-runner/dispatcher) once, when Lambda starts it. So it is not in the
// settings of the function, where everybody who may look at the account could read it. The dispatcher reads it from
// process.env for each request, and does not know where it came from. The SDK is part of Lambda's Node.
import { SecretsManagerClient, GetSecretValueCommand } from '@aws-sdk/client-secrets-manager';

const { SecretString } = await new SecretsManagerClient().send(new GetSecretValueCommand({ SecretId: process.env.SECRET_ID }));
process.env.CODE_RUNNER_SECRET = SecretString;

export { handler } from './index.mjs';
