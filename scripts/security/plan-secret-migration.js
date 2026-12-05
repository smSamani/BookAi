#!/usr/bin/env node
import { migrationPlanFromAudit, scanSecretFiles } from "./secret-audit-lib.js";

const audit = scanSecretFiles();
console.log(JSON.stringify(migrationPlanFromAudit(audit), null, 2));
