export function isPublicRegistrationEnabled() {
  if (process.env.NODE_ENV !== "production") {
    return process.env.PUBLIC_REGISTRATION_ENABLED !== "false";
  }

  return process.env.PUBLIC_REGISTRATION_ENABLED === "true";
}
