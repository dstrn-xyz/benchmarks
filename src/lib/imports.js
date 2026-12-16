/*
 * copyright 2019-2026 dstrn
 * licensed under the apache license, version 2.0
 * https://www.apache.org/licenses/LICENSE-2.0
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const __importsDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__importsDir, '../..');

let _fwBase = null;

export function setFrameworkBase(p) {
  _fwBase = p;
}

export function frameworkSourceKind() {
  const env = process.env.DFW_FRAMEWORK_PATH;
  const setupDir = path.join(projectRoot, 'framework-source');
  const nodeModulesDir = path.join(projectRoot, 'node_modules', '@dstrn', 'framework');
  const siblingDir = path.join(projectRoot, '..', 'dframework');
  if (_fwBase) {
    if (env && _fwBase === env) return 'env';
    if (fs.existsSync(setupDir) && _fwBase === setupDir) return 'framework-source';
    if (fs.existsSync(nodeModulesDir) && _fwBase === nodeModulesDir) return 'node-modules';
    if (_fwBase === siblingDir) return 'sibling-dframework';
    return 'explicit';
  }
  if (env) return 'env';
  if (fs.existsSync(setupDir)) return 'framework-source';
  if (fs.existsSync(nodeModulesDir)) return 'node-modules';
  return 'sibling-dframework';
}

export function resolveFrameworkBase() {
  if (_fwBase) return _fwBase;
  const env = process.env.DFW_FRAMEWORK_PATH;
  if (env) return env;

  const setupDir = path.join(projectRoot, 'framework-source');
  if (fs.existsSync(setupDir)) return setupDir;

  const nodeModulesDir = path.join(projectRoot, 'node_modules', '@dstrn', 'framework');
  if (fs.existsSync(nodeModulesDir)) return nodeModulesDir;

  return path.join(projectRoot, '..', 'dframework');
}

export function fwImport(relativePath) {
  const fullPath = path.resolve(resolveFrameworkBase(), relativePath);
  return import(pathToFileURL(fullPath).href);
}
