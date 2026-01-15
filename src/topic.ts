import {
  CreateTopicCommand,
  ListSubscriptionsByTopicCommand,
  PublishCommand,
  SubscribeCommand,
  Subscription,
} from '@aws-sdk/client-sns';
import {
  SNSClientContext,
  SNSEnhancedTopic,
  SNSPublishOptions,
  SNSSubscriptionProtocol,
  SNSTopicConfiguration,
} from './types/index';
import { RawSnsEndpoint } from './types/internal';
import { buildMessage } from './util';

// eslint-disable-next-line import/prefer-default-export
export async function getTopic<CTX extends SNSClientContext = SNSClientContext>(
  context: CTX,
  endpoints: Record<string, RawSnsEndpoint>,
  localName: string,
  config: SNSTopicConfiguration,
): Promise<SNSEnhancedTopic<CTX>> {
  const name = config.name || localName;
  const { endpoint } = config;

  const ep = endpoints[endpoint || 'default'];
  const topicArn = name.startsWith('arn:aws:') ? name : `${ep.baseTopicArn}:${name}`;

  const topic: SNSEnhancedTopic<CTX> = {
    name: localName,
    arn: topicArn,

    async publish<M extends object>(
      ctx: CTX,
      message: M,
      options?: SNSPublishOptions,
    ) {
      const args = buildMessage(ctx, {
        topicArn,
        message,
        options: options || {},
      });
      const command = new PublishCommand(args);
      return ep.sns.send(command);
    },

    async createTopic(
      ctx: CTX,
      attributes?: Record<string, string>,
      tags?: Array<{ Key: string; Value: string }>,
    ) {
      const command = new CreateTopicCommand({
        Name: name,
        Attributes: attributes || {},
        Tags: tags || [],
      });
      return ep.sns.send(command);
    },

    async subscribeTopic(
      ctx: CTX,
      protocol: SNSSubscriptionProtocol,
      subscribeEndpoint: string,
      attributes?: Record<string, string>,
    ) {
      const command = new SubscribeCommand({
        Protocol: protocol,
        TopicArn: topicArn,
        Attributes: attributes || {},
        Endpoint: subscribeEndpoint,
        ReturnSubscriptionArn: true,
      });
      const result = await ep.sns.send(command);
      return result.SubscriptionArn;
    },

    async listSubscriptionsByTopic(
      ctx: CTX,
      options: { nextToken?: string; limit?: number } = {},
    ): Promise<Subscription[]> {
      const { nextToken, limit = 1000 } = options;
      const command = new ListSubscriptionsByTopicCommand({
        TopicArn: topicArn,
        NextToken: nextToken || undefined,
      });
      const { NextToken, Subscriptions } = await ep.sns.send(command);
      const remaining = limit - (Subscriptions?.length || 0);

      if (NextToken && remaining > 0 && Subscriptions) {
        return Subscriptions.concat(
          await topic.listSubscriptionsByTopic(ctx, {
            nextToken: NextToken,
            limit: remaining,
          }),
        );
      }
      return Subscriptions || [];
    },
  };

  return topic;
}
