import { GoogleGenAI, Type } from "@google/genai";

export const ai = new GoogleGenAI({ 
  apiKey: process.env.GEMINI_API_KEY || '' 
});

export const CRAYFISH_VOTE_PROMPT = `
Identify the species of crayfish in this image. 
Return ONLY a JSON object with the scientific name and common name in Czech.
If no crayfish is present, set speciesFound to false.
JSON schema: { "scientificName": string, "commonName": string, "speciesFound": boolean }
`;

export const IDENTIFY_CRAYFISH_PROMPT = `
Provide a CONCISE identification report for this crayfish species: {species}.
Context: The user is in Central Europe (Czech Republic).
Answer in Czech using Markdown (keep it brief, max 2 sentences per point):
1. Header with Common and Scientific name.
2. Ecological status (Native/Non-native/Invasive).
3. KEY physical features (max 2).
4. Regions of occurrence in the Czech Republic (Kraje výskytu v ČR). List specific regions if known, or general distribution.
5. Brief legal/conservation advice.
`;

export const crayfishResponseSchema = {
  type: Type.OBJECT,
  properties: {
    scientificName: { type: Type.STRING },
    commonName: { type: Type.STRING },
    speciesFound: { type: Type.BOOLEAN }
  },
  required: ["scientificName", "commonName", "speciesFound"]
};
