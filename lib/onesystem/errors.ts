export class OneSystemError extends Error {
  constructor(message: string, readonly code = "ONESYSTEM_ERROR") {
    super(message);
  }
}

export class PermissionError extends OneSystemError {
  constructor(message = "You do not have permission to perform this action.") {
    super(message, "PERMISSION_DENIED");
  }
}

export class ConfigurationError extends OneSystemError {
  constructor(message = "Supabase is not configured for this environment.") {
    super(message, "SUPABASE_NOT_CONFIGURED");
  }
}
