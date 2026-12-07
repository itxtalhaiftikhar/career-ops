/**
 * workspace-output.mjs — one containment check for every writer that puts an
 * artifact in the tracker workspace.
 *
 * generate-pdf.mjs and img-to-pdf.mjs already refuse a destination outside the
 * tracker workspace before writing. The CV builders accepted any path, so a
 * mode that derives the name from a posting or a model reply could write
 * outside the data root. This is the shared spelling of the boundary they
 * enforce: lexical containment first, then the same check after resolving
 * symlinks, so an `output/` directory that is a link to another location is
 * outside by fact even when it is inside by spelling.
 */

import { getCareerOpsRoot } from '../path-resolver.mjs';
import { pathIsInsideCanonical, resolveWorkspaceRootFor } from '../tracker-utils.mjs';

/**
 * @param {string} outputPath - Absolute output path to validate.
 * @param {string} [workspaceRoot] - Boundary; defaults to the tracker workspace.
 * @returns {boolean} True only when the path is inside the workspace, both
 *   lexically and after resolving symlinks.
 */
export function isWorkspaceOutput(outputPath, workspaceRoot = resolveWorkspaceRootFor(getCareerOpsRoot())) {
  return pathIsInsideCanonical(outputPath, workspaceRoot);
}