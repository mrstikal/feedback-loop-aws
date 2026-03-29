import AjvModule, { type ErrorObject, type JSONSchemaType } from 'ajv';

export interface ValidationError {
  field: string;
  message: string;
}

interface FeedbackPayload {
  feedbackId?: string;
  customerId: string;
  source: string;
  message: string;
  metadata?: Record<string, string>;
  createdAt?: string;
}

const Ajv = ((AjvModule as unknown as { default?: unknown }).default ?? AjvModule) as new (
  options?: Record<string, unknown>,
) => unknown;
const ajv = new Ajv({ allErrors: true, strict: true }) as {
  compile: <T>(schema: JSONSchemaType<T>) => ((data: unknown) => boolean) & {
    errors?: ErrorObject[] | null;
  };
};
const schema: JSONSchemaType<FeedbackPayload> = {
  type: 'object',
  properties: {
    feedbackId: { type: 'string', minLength: 3, maxLength: 128, nullable: true },
    customerId: { type: 'string', minLength: 1, maxLength: 128 },
    source: { type: 'string', minLength: 1, maxLength: 64 },
    message: { type: 'string', minLength: 3, maxLength: 4000 },
    metadata: {
      type: 'object',
      nullable: true,
      required: [],
      additionalProperties: { type: 'string', maxLength: 256 },
    },
    createdAt: {
      type: 'string',
      minLength: 20,
      maxLength: 40,
      pattern: '^\\d{4}-\\d{2}-\\d{2}T',
      nullable: true,
    },
  },
  required: ['customerId', 'source', 'message'],
  additionalProperties: false,
};

const validate = ajv.compile(schema);

const toValidationErrors = (errors: ErrorObject[] | null | undefined): ValidationError[] =>
  (errors ?? []).map((error) => ({
    field: error.instancePath.replace(/^\//, '') || 'payload',
    message: error.message ?? 'Validation error',
  }));

export const validateFeedbackPayload = (
  payload: unknown,
): { valid: boolean; errors?: ValidationError[] } => {
  const valid = validate(payload);
  if (valid) {
    return { valid: true };
  }

  return {
    valid: false,
    errors: toValidationErrors(validate.errors),
  };
};
