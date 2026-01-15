import type { BaseLogger } from 'pino';
import type {
  PublishCommandOutput,
  SNSClientConfig,
  MessageAttributeValue,
  CreateTopicCommandOutput,
  Subscription,
} from '@aws-sdk/client-sns';

// Context interface for SNS operations
export interface SNSClientContext {
  logger: BaseLogger;
  headers?: {
    correlationid?: string;
    [key: string]: string | undefined;
  };
  service?: {
    wrapError?: (error: Error, args?: object) => Error;
  };
  gb?: {
    logger?: BaseLogger;
    wrapError?: (error: Error) => Error;
  };
}

// Topic configuration
export interface SNSTopicConfiguration {
  // The actual topic name on AWS, defaults to the key name if not specified
  name?: string;
  // An endpoint in the set of configured endpoints for this topic to use
  endpoint?: string;
}

// Endpoint configuration
export interface SNSEndpointConfiguration {
  // AWS account ID (required for ARN construction)
  accountId?: string;
  // AWS partition (defaults to 'aws')
  partition?: string;
  // Role to verify when connecting to SNS
  requiredRole?: string;
  // AWS SDK v3 SNS client config
  config: SNSClientConfig;
}

// Message structure for received SNS messages
export interface SNSReceivedMessage {
  Message: string;
  MessageAttributes?: Record<string, MessageAttributeValue>;
  TopicArn?: string;
  MessageId?: string;
  [key: string]: unknown;
}

// Main client configuration
export interface SNSClientConfiguration<
  T extends string,
  Endpoints extends string = 'default',
> {
  topics: Record<T, SNSTopicConfiguration>;
  // Configure named endpoints to be assigned to topics
  endpoints?: Record<Endpoints, SNSEndpointConfiguration>;
  // Function to transform context per-message (for correlation ID extraction, etc.)
  contextFunction?: (
    context: SNSClientContext,
    message: SNSReceivedMessage
  ) => SNSClientContext | Promise<SNSClientContext>;
}

// Options for publish operation
export interface SNSPublishOptions {
  MessageAttributes?: Record<string, MessageAttributeValue>;
  correlationid?: string;
  // Additional options passed directly to PublishCommand
  [key: string]: unknown;
}

// Subscribe protocols
export type SNSSubscriptionProtocol =
  | 'http'
  | 'https'
  | 'email'
  | 'email-json'
  | 'sms'
  | 'sqs'
  | 'application'
  | 'lambda'
  | 'firehose';

// Enhanced topic interface - returned by the factory
export interface SNSEnhancedTopic<CTX extends SNSClientContext = SNSClientContext> {
  name: string;
  arn: string;

  // Publish a message to this topic
  publish<M extends object>(
    context: CTX,
    message: M,
    options?: SNSPublishOptions
  ): Promise<PublishCommandOutput>;

  // Create the topic if it doesn't exist
  createTopic(
    context: CTX,
    attributes?: Record<string, string>,
    tags?: Array<{ Key: string; Value: string }>
  ): Promise<CreateTopicCommandOutput>;

  // Subscribe to this topic
  subscribeTopic(
    context: CTX,
    protocol: SNSSubscriptionProtocol,
    endpoint: string,
    attributes?: Record<string, string>
  ): Promise<string | undefined>;

  // List subscriptions for this topic
  listSubscriptionsByTopic(
    context: CTX,
    options?: { nextToken?: string; limit?: number }
  ): Promise<Subscription[]>;
}

// Main client interface
export interface SNSEnhancedClient<
  T extends string,
  Endpoints extends string = 'default',
  CTX extends SNSClientContext = SNSClientContext,
> {
  topics: Record<T, SNSEnhancedTopic<CTX>>;
  endpoints: Record<Endpoints, unknown>;
}

// Event types for message handling callbacks
export interface SNSCallInfo {
  operationName: string;
  message?: SNSReceivedMessage;
  topicArn?: string;
}

// Message handler function type
export type SNSMessageHandler<T = unknown, CTX extends SNSClientContext = SNSClientContext> = (
  context: CTX,
  message: T,
  metadata: Omit<SNSReceivedMessage, 'Message'>
) => Promise<void> | void;

// Callback interface for message handler events
export interface MessageHandlerCallbacks {
  onStart?: (callInfo: SNSCallInfo) => void;
  onFinish?: (callInfo: SNSCallInfo) => void;
  onError?: (callInfo: SNSCallInfo, error: Error) => void;
}
