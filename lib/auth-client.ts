"use client";

import { createAuthClient } from "better-auth/react";
import { organizationClient } from "better-auth/client/plugins";

// Same origin as the app: /api/auth.
export const authClient = createAuthClient({ plugins: [organizationClient()] });
