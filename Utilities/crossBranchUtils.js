// Parse shared targets from comma/semicolon separated string
function parseSharedTargets(sharedWith) {
  if (!sharedWith || sharedWith.trim() === '') return [];
  
  const cleaned = sharedWith.replace(/;/g, ',');
  return cleaned.split(',')
    .map(t => t.trim().toLowerCase())
    .filter(t => t.length > 0);
}

// Find partner course(s) for cross-branch/section scheduling
function findPartnerCourse(course, candidatePool, assignedIds) {
  if (!course.sharedWith || course.sharedWith.trim() === '') {
    return null;
  }

  const courseTargets = parseSharedTargets(course.sharedWith);
  if (courseTargets.length === 0) return null;

  const courseBranch = course.branch.toLowerCase();
  const courseSection = (course.section || 'ALL').toLowerCase();
  const courseCode = course.code.toLowerCase();
  const courseYear = String(course.year);

  for (const candidate of candidatePool) {
    // Skip if already assigned or same course
    if (assignedIds.has(candidate._id.toString()) || 
        candidate._id.toString() === course._id.toString()) {
      continue;
    }

    // Must be same course code
    if (candidate.code.toLowerCase() !== courseCode) {
      continue;
    }

    const candidateBranch = candidate.branch.toLowerCase();
    const candidateSection = (candidate.section || 'ALL').toLowerCase();
    const candidateYear = String(candidate.year);
    
    // Must be same year
    if (candidateYear !== courseYear) {
      continue;
    }

    // Create identifiers for matching
    const candidateFullId = `${candidateBranch}-${candidateSection}`;
    const courseFullId = `${courseBranch}-${courseSection}`;

    // Must be different branch OR different section
    if (candidateBranch === courseBranch && candidateSection === courseSection) {
      continue;
    }

    // Check if candidate matches our targets (branch, section, or branch-section combination)
    const matchesTarget = courseTargets.some(target => {
      const targetLower = target.toLowerCase();
      return targetLower === candidateBranch || 
             targetLower === candidateSection ||
             targetLower === candidateFullId ||
             targetLower === candidate.code.toLowerCase();
    });

    if (!matchesTarget) {
      continue;
    }

    // Check if we are in candidate's targets
    const candidateTargets = parseSharedTargets(candidate.sharedWith || '');
    const weMatchCandidate = candidateTargets.some(target => {
      const targetLower = target.toLowerCase();
      return targetLower === courseBranch || 
             targetLower === courseSection ||
             targetLower === courseFullId ||
             targetLower === course.code.toLowerCase();
    });

    if (!weMatchCandidate) {
      continue;
    }

    return candidate;
  }

  return null;
}

module.exports = {
  parseSharedTargets,
  findPartnerCourse
};