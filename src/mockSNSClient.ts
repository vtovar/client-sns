import type { PublishCommandOutput, Subscription } from '@aws-sdk/client-sns';
import {
  SNSClientContext,
  SNSEnhancedClient,
  SNSEnhancedTopic,
  SNSMessageHandler,
  SNSPublishOptions,
  SNSSubscriptionProtocol,
  SNSReceivedMessage,
  MessageHandlerCallbacks,
} from './types/index';
import { buildMessage, messageHandlerFunc } from './util';

interface MockTopicState<CTX extends SNSClientContext> {
  subscriber?: SNSMessageHandler<unknown, CTX>;
}

export interface MockSNSClientOptions<CTX extends SNSClientContext = SNSClientContext> {
  contextFunction?: (ctx: CTX, message: SNSReceivedMessage) => CTX | Promise<CTX>;
  callbacks?: MessageHandlerCallbacks;
}

export class MockSNSClient<
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  T extends string = string,
  CTX extends SNSClientContext = SNSClientContext,
> {
  private topicMocks: Record<string, MockTopicState<CTX>> = {};

  private options: MockSNSClientOptions<CTX>;

  constructor(options: MockSNSClientOptions<CTX> = {}) {
    this.options = options;
  }

  async mockSubscribeTopic(
    topic: string,
    handler: SNSMessageHandler<unknown, CTX>,
  ): Promise<void> {
    if (!this.topicMocks[topic]) {
      this.topicMocks[topic] = {};
    }
    this.topicMocks[topic].subscriber = handler;
  }

  resetMocks(): void {
    Object.values(this.topicMocks).forEach((topicMock) => {
      // eslint-disable-next-line no-param-reassign
      delete topicMock.subscriber;
    });
  }

  createMockTopic(topicName: string): SNSEnhancedTopic<CTX> {
    const mockArn = `arn:aws:sns:us-east-1:123456789012:${topicName}`;

    const topic: SNSEnhancedTopic<CTX> = {
      name: topicName,
      arn: mockArn,

      publish: async <M extends object>(
        context: CTX,
        message: M,
        options?: SNSPublishOptions,
      ): Promise<PublishCommandOutput> => {
        const mock = this.topicMocks[topicName];
        const fn = mock?.subscriber;

        if (!fn) {
          const logger = context.gb?.logger || context.logger;
          logger.warn('Publishing to mock topic with no subscriber');
        } else {
          const args = buildMessage(context, {
            topicArn: mockArn,
            message,
            options: options || {},
          });
          await messageHandlerFunc(
            context,
            fn,
            this.options.callbacks,
            this.options.contextFunction,
          )(args as unknown as SNSReceivedMessage);
        }

        return {
          MessageId: `mock-${Date.now()}`,
          $metadata: {},
        };
      },

      createTopic: async () => ({
        TopicArn: mockArn,
        $metadata: {},
      }),

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      subscribeTopic: async (ctx: CTX, protocol: SNSSubscriptionProtocol, endpoint: string): Promise<string> => `arn:aws:sns:us-east-1:123456789012:${topicName}:mock-subscription`,

      listSubscriptionsByTopic: async (): Promise<Subscription[]> => [],
    };

    return topic;
  }
}

// Factory function to create mock client
export function createMockSNSClient<
  T extends string,
  CTX extends SNSClientContext = SNSClientContext,
>(
  topics: T[],
  options?: MockSNSClientOptions<CTX>,
): SNSEnhancedClient<T, 'default', CTX> {
  const mock = new MockSNSClient<T, CTX>(options);

  return {
    topics: topics.reduce(
      (acc, topicName) => {
        acc[topicName] = mock.createMockTopic(topicName);
        return acc;
      },
      {} as Record<T, SNSEnhancedTopic<CTX>>,
    ),
    endpoints: {
      default: {},
    } as Record<'default', unknown>,
  };
}
