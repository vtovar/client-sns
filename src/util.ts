import { v4 as uuid } from 'uuid';
import type { PublishCommandInput, MessageAttributeValue } from '@aws-sdk/client-sns';
import {
  SNSClientContext,
  SNSPublishOptions,
  SNSReceivedMessage,
  SNSMessageHandler,
  SNSCallInfo,
  MessageHandlerCallbacks,
} from './types/index';

export interface BuildMessageArgs {
  topicArn: string;
  message: object;
  options: SNSPublishOptions;
}

export function buildMessage(
  context: SNSClientContext,
  { topicArn, message, options = {} }: BuildMessageArgs,
): PublishCommandInput {
  const { MessageAttributes, correlationid, ...restOfOptions } = options;
  const correlationId = correlationid || context.headers?.correlationid || uuid();

  const attributes: Record<string, MessageAttributeValue> = {
    CorrelationId: {
      DataType: 'String',
      StringValue: correlationId,
    },
    ...MessageAttributes,
  };

  return {
    TopicArn: topicArn,
    Message: JSON.stringify(message),
    MessageAttributes: attributes,
    ...restOfOptions,
  };
}

export function messageHandlerFunc<T = unknown, CTX extends SNSClientContext = SNSClientContext>(
  context: CTX,
  handler: SNSMessageHandler<T, CTX>,
  callbacks?: MessageHandlerCallbacks,
  contextFunction?: (ctx: CTX, message: SNSReceivedMessage) => CTX | Promise<CTX>,
) {
  return async (message: SNSReceivedMessage): Promise<void> => {
    const { Message, ...rest } = message;
    const callInfo: SNSCallInfo = {
      operationName: 'handleSNSMessage',
      message,
    };

    callbacks?.onStart?.(callInfo);

    let messageContext = context;
    if (contextFunction) {
      messageContext = await contextFunction(context, message);
    }

    const logger = messageContext?.gb?.logger || messageContext.logger;
    const wrapError = messageContext.service?.wrapError || messageContext.gb?.wrapError;
    const errorWrap = wrapError || ((e: Error) => e);

    let parsedMessage: T;
    try {
      parsedMessage = JSON.parse(Message) as T;
    } catch (error) {
      logger.error(errorWrap(error as Error), 'Failed to parse SNS Message as JSON');
      callbacks?.onError?.(callInfo, error as Error);
      throw error;
    }

    try {
      await handler(messageContext, parsedMessage, rest);
      callbacks?.onFinish?.(callInfo);
    } catch (error) {
      logger.error(errorWrap(error as Error), 'Failed to handle message');
      callbacks?.onError?.(callInfo, error as Error);
      throw error;
    }
  };
}
