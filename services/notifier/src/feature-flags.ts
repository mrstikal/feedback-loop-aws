const parseBoolean = (value: string | undefined, defaultValue: boolean): boolean => {
  if (value === undefined) {
    return defaultValue;
  }
  return value.toLowerCase() === 'true';
};

export const isSlackNotificationsEnabled = (): boolean =>
  parseBoolean(process.env.FF_ENABLE_SLACK_NOTIFICATIONS, true);

export const isAuditLogEnabled = (): boolean => parseBoolean(process.env.FF_ENABLE_AUDIT_LOG, true);
