import type { BaseLogger } from 'pino';
import { SNSClientConfiguration, SNSClientContext } from '../src/types/index';
import { createSNSClient } from '../src';

const snsHost = process.env.SNS_HOST || '127.0.0.1';
const snsPort = process.env.SNS_PORT || 4566;

const topicConfig: SNSClientConfiguration<'testTopic'> = {
  endpoints: {
    default: {
      accountId: process.env.SNS_ACCOUNT_ID || '000000000000',
      config: {
        region: 'us-east-1',
        endpoint: `http://${snsHost}:${snsPort}`,
        credentials: {
          accessKeyId: 'key',
          secretAccessKey: 'secret',
        },
      },
    },
  },
  topics: {
    testTopic: {
      name: 'sample-topic',
    },
  },
};

const fakeContext: SNSClientContext = {
  logger: console as unknown as BaseLogger,
  headers: { correlationid: `test-${Date.now()}` },
};

describe('SNS Client', () => {
  const oldFetch = global.fetch;

  beforeEach(() => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        text: () => Promise.resolve('{"region":"us-east-1","accountId":"000000000000"}'),
      }),
    ) as any;
  });

  afterEach(() => {
    global.fetch = oldFetch;
  });

  test('Creates SNS client with topics', async () => {
    const sns = await createSNSClient(fakeContext, topicConfig);
    expect(sns).toBeTruthy();
    expect(sns.topics.testTopic).toBeTruthy();
    expect(sns.topics.testTopic.arn).toContain('sample-topic');
  });

  test('Creates topic', async () => {
    const sns = await createSNSClient(fakeContext, topicConfig);
    const result = await sns.topics.testTopic.createTopic(fakeContext);
    expect(result.TopicArn).toBeTruthy();
  });

  test('Publishes message with correlation ID', async () => {
    const sns = await createSNSClient(fakeContext, topicConfig);
    // First create the topic
    await sns.topics.testTopic.createTopic(fakeContext);

    const message = { test: true, timestamp: Date.now() };
    const result = await sns.topics.testTopic.publish(fakeContext, message);
    expect(result.MessageId).toBeTruthy();
  });

  test('Subscribes to topic', async () => {
    const sns = await createSNSClient(fakeContext, topicConfig);
    // First create the topic
    await sns.topics.testTopic.createTopic(fakeContext);

    const subscriptionArn = await sns.topics.testTopic.subscribeTopic(
      fakeContext,
      'sqs',
      'arn:aws:sqs:us-east-1:000000000000:test-queue',
    );
    expect(subscriptionArn).toBeTruthy();
  });

  test('Lists subscriptions by topic', async () => {
    const sns = await createSNSClient(fakeContext, topicConfig);
    // First create the topic
    await sns.topics.testTopic.createTopic(fakeContext);

    const subscriptions = await sns.topics.testTopic.listSubscriptionsByTopic(fakeContext);
    expect(Array.isArray(subscriptions)).toBe(true);
  });
});
