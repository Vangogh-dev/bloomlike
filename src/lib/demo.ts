/** The shared demo account. It exists only while DEMO_LOGIN is on. */
export const DEMO_EMAIL = "demo@vernier.local";
export const demoEnabled = () => process.env.DEMO_LOGIN === "true";
