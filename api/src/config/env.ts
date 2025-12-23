import dotenv from "dotenv";
dotenv.config();

export const env = {
  PORT: process.env.PORT ? Number(process.env.PORT) : 4000,
  CLIENT_URL: process.env.CLIENT_URL || "http://localhost:3000",
};
