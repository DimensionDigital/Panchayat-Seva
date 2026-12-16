import { workflowDefinitions } from "../workflow/definitions";
import type { Db } from "./db";

export async function syncWorkflowDefinitions(db: Db): Promise<void> {
  for (const definition of Object.values(workflowDefinitions)) {
    await db.workflowDefinition.upsert({
      where: { key_version: { key: definition.key, version: definition.version } },
      create: {
        key: definition.key,
        version: definition.version,
        definition: JSON.parse(JSON.stringify(definition)),
      },
      update: {
        definition: JSON.parse(JSON.stringify(definition)),
      },
    });
  }
}
