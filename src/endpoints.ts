import { SNSClient } from '@aws-sdk/client-sns';
import { GetCallerIdentityCommand, STSClient } from '@aws-sdk/client-sts';
import mapValues from 'lodash.mapvalues';
import { SNSClientContext, SNSEndpointConfiguration } from './types/index';
import { RawSnsEndpoint } from './types/internal';

let identityPromise: Promise<{ region: string; accountId: string }> | undefined;

async function getIdentityInfo() {
  if (!identityPromise) {
    identityPromise = (async () => {
      try {
        const controller = new AbortController();
        const id = setTimeout(() => controller.abort(), 2500);

        const identityUrl = 'http://169.254.169.254/latest/dynamic/instance-identity/document';
        const response = await fetch(identityUrl, { method: 'get', signal: controller.signal });
        clearTimeout(id);
        const body = await response.text();
        const { accountId, region } = JSON.parse(body);
        return { accountId, region };
      } catch (error) {
        throw new Error(
          'Unable to fetch instance identity document for automatic SNS configuration',
        );
      }
    })();
  }
  return identityPromise;
}

const defaultConfig: SNSEndpointConfiguration = {
  config: {},
};

// eslint-disable-next-line import/prefer-default-export
export async function buildEndpoints<
  Endpoints extends string = 'default',
  CTX extends SNSClientContext = SNSClientContext,
>(
  context: CTX,
  endpointConfig?: Record<Endpoints, SNSEndpointConfiguration>,
): Promise<Record<Endpoints, RawSnsEndpoint>> {
  const epConfig: Record<string, SNSEndpointConfiguration> = endpointConfig || {
    default: defaultConfig,
  };

  const needsLocalInfo = Object.values(epConfig).find((c) => {
    const ep = c as SNSEndpointConfiguration;
    return !ep.accountId || !ep.config.region;
  });
  if (needsLocalInfo) {
    context.logger.info('Fetching region for SNS configuration');
  }
  const self = needsLocalInfo ? await getIdentityInfo() : undefined;

  // Validate required roles
  const roles = Object.values(epConfig)
    .filter((c) => (c as SNSEndpointConfiguration).requiredRole)
    .reduce((acc, c) => {
      acc.add((c as SNSEndpointConfiguration).requiredRole!);
      return acc;
    }, new Set<string>());

  if (roles.size) {
    const sts = new STSClient({ apiVersion: '2011-06-15' });
    const { Arn: actualRoleArn } = await sts.send(new GetCallerIdentityCommand({}));
    await Promise.all(
      [...roles].map(async (role) => {
        if (!actualRoleArn?.includes(role)) {
          throw new Error(`Role is ${actualRoleArn} but required to contain ${role}`);
        }
      }),
    );
  }

  return mapValues(epConfig, ({ config, accountId, partition = 'aws' }) => {
    const region = config.region || self?.region;
    const finalAccountId = accountId || self?.accountId;

    if (!finalAccountId) {
      throw new Error('accountId is required to configure SNS client');
    }

    const sns = new SNSClient({
      region,
      ...config,
    });

    return {
      config,
      sns,
      accountId: finalAccountId,
      region: region!,
      partition,
      baseTopicArn: `arn:${partition}:sns:${region}:${finalAccountId}`,
    };
  }) as Record<Endpoints, RawSnsEndpoint>;
}
