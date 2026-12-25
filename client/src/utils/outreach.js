// Message drafts shown in the Outreach page and the application drawer. They state only what is
// on the resume (via the saved profile), because they go out under your name.

/** "Indraprastha Institute … (IIIT-Delhi)" -> "IIIT-Delhi" */
export function shortUniversity(name = '') {
  return (String(name).match(/\(([^)]+)\)/) || [])[1] || name || '';
}

export function buildOutreachMessages({
  company,
  roleTitle,
  roleType,
  contactName,
  university,
  matchedSkills,
  jobUrl,
  profile,
}) {
  const p = profile || {};
  const first = (contactName || 'there').trim().split(' ')[0] || 'there';
  const comp = company || 'your company';
  const intern = roleType === 'Internship';
  const role = roleTitle || (intern ? 'Software Engineer Intern' : 'Software Engineer');
  const year = p.graduationYear || 2027;
  const uni = shortUniversity(university || p.university) || 'my university';
  const cgpa = p.cgpa ? `, ${p.cgpa} CGPA` : '';
  const list = Array.isArray(matchedSkills)
    ? matchedSkills
    : String(matchedSkills || '').split(',').map((s) => s.trim()).filter(Boolean);
  const skills = (list.length ? list : p.skills || []).slice(0, 5).join(', ') || 'Python and JavaScript';
  const link = jobUrl ? ` (${jobUrl})` : '';
  const me = p.name || 'Danish Nazib Ansari';
  const firstMe = me.split(' ')[0];
  const work = (p.projects || []).slice(0, 2);
  const bullets = work.length
    ? work.map((x) => `• ${x.name}: ${x.impact}`).join('\n')
    : `• Projects built with ${skills}`;
  const workNames = work.map((x) => x.name).join(' and ');

  const note = `Hi ${first}, I'm ${firstMe}, a final-year CS student at ${uni} (${year} batch${cgpa}). I'm applying for ${role} at ${comp} and work with ${list.length ? list.slice(0, 3).join(', ') : 'Python and JavaScript'}. Would love to connect!`;
  const connectionNote = note.length <= 295
    ? note
    : `Hi ${first}, I'm ${firstMe}, a final-year CS student at ${uni} (${year} batch), applying to ${comp}. Would love to connect!`.slice(0, 295);

  const blurb = `${me} is a final-year B.Tech Computer Science and Biosciences student at ${uni} (${year} batch${cgpa}) who works with ${skills}.${workNames ? ` Recent projects: ${workNames}.` : ''} ${firstMe} has solved 500+ DSA problems and is applying for the ${role} role at ${comp}.`;

  const referralRequest = `Hi ${first},\n\nThanks for connecting! I'm a final-year student at ${uni} (${year} batch${cgpa}), applying for the ${role} role at ${comp}${link}. If you think my profile fits, would you be open to referring me?\n\nTo save you time, here is a blurb you can paste into the referral form:\n\n"${blurb}"\n\nMy resume is attached. I completely understand if you're busy. Thank you either way!\n\nBest,\n${me}`;

  const hmColdEmail = `Subject: ${role} at ${comp}: ${me}, ${uni} ${year}\n\nHi ${first},\n\nI recently applied for the ${role} role at ${comp}${link} and wanted to reach out directly. I'm a final-year Computer Science and Biosciences student at ${uni} (${year} batch${cgpa}).\n\nWork that relates to this role:\n${bullets}\n\nI'd be glad to do an online assessment or a short call. My resume is attached.\n\nBest regards,\n${me}`;

  const recruiterPing = `Hi ${first},\n\nI just applied for the ${role} role at ${comp}${link}. A quick summary:\n• ${uni}, B.Tech Computer Science and Biosciences, graduating ${year}${cgpa}\n• Works with ${skills}\n• 500+ DSA problems solved across LeetCode, GeeksforGeeks and Codeforces\n\nI'd love to be considered for the next step. Happy to share anything else you need.\n\nBest,\n${me}`;

  const followUp = `Hi ${first},\n\nFollowing up on my earlier note about the ${role} role at ${comp}${link}. I'm still very interested. Is there any update on the timeline, or anything else I can send?\n\nThanks for your time,\n${me}`;

  return {
    connectionNote,
    referralRequest,
    alumniReferral: referralRequest,
    hmColdEmail,
    recruiterPing,
    sevenDayFollowUp: followUp,
  };
}
