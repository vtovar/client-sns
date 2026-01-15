import type { BaseLogger } from 'pino';
import { v4 as uuid } from 'uuid';
import { createMockSNSClient, MockSNSClient } from '../src/mockSNSClient';
import { SNSClientContext } from '../src/types/index';

const fakeContext: SNSClientContext = {
  logger: console as unknown as BaseLogger,
  headers: { correlationid: `test-${Date.now()}` },
};

describe('Mock SNS Client', () => {
  test('Creates mock client with topics', () => {
    const mock = createMockSNSClient(['topic1', 'topic2']);
    expect(mock.topics.topic1).toBeTruthy();
    expect(mock.topics.topic2).toBeTruthy();
    expect(mock.topics.topic1.arn).toContain('topic1');
    expect(mock.topics.topic2.arn).toContain('topic2');
  });

  test('Publishes to mock topic with subscriber', async () => {
    const mockClient = new MockSNSClient<string, SNSClientContext>();
    const messageKey = uuid();
    let receivedMessage: any;

    await mockClient.mockSubscribeTopic('test-topic', async (ctx, message) => {
      receivedMessage = message;
    });

    const topic = mockClient.createMockTopic('test-topic');
    await topic.publish(fakeContext, { key: messageKey });

    expect(receivedMessage).toBeTruthy();
    expect(receivedMessage.key).toBe(messageKey);
  });

  test('Warns when publishing without subscriber', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation();
    const mock = createMockSNSClient(['orphan-topic']);

    await mock.topics['orphan-topic'].publish(fakeContext, { test: true });

    expect(warnSpy).toHaveBeenCalledWith('Publishing to mock topic with no subscriber');
    warnSpy.mockRestore();
  });

  test('Context function transforms context', async () => {
    let transformedContext: SNSClientContext | undefined;

    const mockClient = new MockSNSClient<string, SNSClientContext>({
      contextFunction: (ctx) => ({
        ...ctx,
        headers: { correlationid: 'transformed-id' },
      }),
    });

    await mockClient.mockSubscribeTopic('test-topic', async (ctx) => {
      transformedContext = ctx;
    });

    const topic = mockClient.createMockTopic('test-topic');
    await topic.publish(fakeContext, { test: true });

    expect(transformedContext?.headers?.correlationid).toBe('transformed-id');
  });

  test('Reset mocks clears subscribers', async () => {
    const mockClient = new MockSNSClient<string, SNSClientContext>();
    await mockClient.mockSubscribeTopic('test-topic', async () => {});

    mockClient.resetMocks();

    const warnSpy = jest.spyOn(console, 'warn').mockImplementation();
    const topic = mockClient.createMockTopic('test-topic');
    await topic.publish(fakeContext, { test: true });

    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  test('Mock topic createTopic returns expected structure', async () => {
    const mock = createMockSNSClient(['my-topic']);
    const result = await mock.topics['my-topic'].createTopic(fakeContext);

    expect(result.TopicArn).toContain('my-topic');
    expect(result.$metadata).toBeDefined();
  });

  test('Mock topic subscribeTopic returns subscription ARN', async () => {
    const mock = createMockSNSClient(['my-topic']);
    const subscriptionArn = await mock.topics['my-topic'].subscribeTopic(
      fakeContext,
      'sqs',
      'arn:aws:sqs:us-east-1:123:test-queue',
    );

    expect(subscriptionArn).toContain('my-topic');
    expect(subscriptionArn).toContain('mock-subscription');
  });

  test('Mock topic listSubscriptionsByTopic returns empty array', async () => {
    const mock = createMockSNSClient(['my-topic']);
    const subscriptions = await mock.topics['my-topic'].listSubscriptionsByTopic(fakeContext);

    expect(Array.isArray(subscriptions)).toBe(true);
    expect(subscriptions.length).toBe(0);
  });

  test('Publish returns mock MessageId', async () => {
    const mock = createMockSNSClient(['my-topic']);
    const result = await mock.topics['my-topic'].publish(fakeContext, { test: true });

    expect(result.MessageId).toBeTruthy();
    expect(result.MessageId).toContain('mock-');
    expect(result.$metadata).toBeDefined();
  });

  test('Correlation ID is propagated from context', async () => {
    const mockClient = new MockSNSClient<string, SNSClientContext>();
    let receivedMetadata: any;

    await mockClient.mockSubscribeTopic('test-topic', async (ctx, message, metadata) => {
      receivedMetadata = metadata;
    });

    const contextWithCorrelation: SNSClientContext = {
      logger: console as unknown as BaseLogger,
      headers: { correlationid: 'my-correlation-id' },
    };

    const topic = mockClient.createMockTopic('test-topic');
    await topic.publish(contextWithCorrelation, { test: true });

    expect(receivedMetadata?.MessageAttributes?.CorrelationId?.StringValue).toBe(
      'my-correlation-id',
    );
  });
});
