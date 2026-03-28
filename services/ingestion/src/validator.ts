import Ajv2019 from 'ajv/dist/2019.js';
import { type ErrorObject } from 'ajv';

const AjvCtor = Ajv2019 as unknown as new (options?: {
  allErrors: boolean;
  removeAdditional: boolean;
}) => {
  compile: (schema: object) => ((data: unknown) => boolean) & { errors?: ErrorObject[] | null };
};
const ajv = new AjvCtor({ allErrors: true, removeAdditional: true });

const schema = {
  type: 'object',
  required: ['customerId', 'source', 'message'],
  additionalProperties: false,
  properties: {
    feedbackId: { type: 'string', minLength: 3, maxLength: 128 },
    customerId: { type: 'string', minLength: 1, maxLength: 128 },
    source: { type: 'string', minLength: 1, maxLength: 64 },
    message: { type: 'string', minLength: 3, maxLength: 4000 },
    metadata: {
      type: 'object',
      additionalProperties: { type: 'string', maxLength: 256 },
    },
    createdAt: { type: 'string', format: 'date-time' },
  },
} as const;

const validate = ajv.compile(schema);

export const validateFeedbackPayload = (
  payload: unknown,
): { valid: boolean; errors?: ErrorObject[] | null } => {
  const valid = validate(payload);
  return {
    valid,
    errors: validate.errors,
  };
};
