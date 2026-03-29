const parseBoolean = (value: string | undefined, defaultValue: boolean): boolean => {
  if (value === undefined) {
    return defaultValue;
  }
  return value.toLowerCase() === 'true';
};

export const isCriticalAlertsEnabled = (): boolean =>
  parseBoolean(process.env.FF_ENABLE_CRITICAL_ALERTS, true);

export const isAuditLogEnabled = (): boolean => parseBoolean(process.env.FF_ENABLE_AUDIT_LOG, true);
