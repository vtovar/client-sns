import { SNSClient } from '@aws-sdk/client-sns';
import { SNSEndpointConfiguration } from './index';

export interface RawSnsEndpoint {
  sns: SNSClient;
  config: SNSEndpointConfiguration['config'];
  region: string;
  accountId: string;
  partition: string;
  baseTopicArn: string;
}
