import { buildEndpoints } from './endpoints';
import { getTopic } from './topic';
import {
  SNSClientConfiguration,
  SNSClientContext,
  SNSEnhancedClient,
  SNSEnhancedTopic,
  SNSTopicConfiguration,
} from './types/index';

export async function createSNSClient<
  T extends string,
  Endpoints extends string = 'default',
  CTX extends SNSClientContext = SNSClientContext,
>(
  context: CTX,
  config: SNSClientConfiguration<T, Endpoints>,
): Promise<SNSEnhancedClient<T, Endpoints, CTX>> {
  const endpoints = await buildEndpoints(context, config.endpoints);
  const all = Object.entries(config.topics);
  const topics = await Promise.all(
    all.map(([name, t]) => getTopic(context, endpoints, name, t as SNSTopicConfiguration)),
  );

  return {
    topics: topics.reduce(
      (acc, t) => {
        acc[t.name as T] = t as SNSEnhancedTopic<CTX>;
        return acc;
      },
      {} as Record<T, SNSEnhancedTopic<CTX>>,
    ),
    endpoints,
  };
}

// Re-export types
export * from './types/index';

// Re-export utilities
export { buildMessage, messageHandlerFunc } from './util';

// Re-export mock client
export { createMockSNSClient, MockSNSClient } from './mockSNSClient';
