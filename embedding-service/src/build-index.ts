import { writeFile } from "node:fs/promises";
import { SpecialtyMatcher } from "./specialty-matcher.js";

const { groups } = await new SpecialtyMatcher().prepare();
await writeFile("vectors.json", JSON.stringify(groups.map(group => group.vectors)));
