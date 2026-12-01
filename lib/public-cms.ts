import { cache } from "react";
import { readCmsContent } from "@/lib/database";

export const readPublicCmsContent = cache(readCmsContent);
