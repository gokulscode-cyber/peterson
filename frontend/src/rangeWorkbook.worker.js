import { createTemplate, readWorkbook } from "./rangeWorkbook.mjs";

self.onmessage = async ({ data }) => {
  try {
    const result = data ? await readWorkbook(data) : await createTemplate();
    self.postMessage({ result });
  } catch (err) {
    self.postMessage({ error: err.message || "Could not process the workbook." });
  }
};
