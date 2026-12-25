function buildGoogleXrayUrl(query) {
  return `https://www.google.com/search?q=${encodeURIComponent(query)}`;
}

function buildLinkedinPeopleUrl(keywords) {
  return `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(keywords)}`;
}

function generateXrayLinks({
  company = 'Databricks',
  university = 'IIIT Delhi',
  location = 'India',
  role = 'Software Engineer',
} = {}) {
  const comp = String(company || 'Databricks').trim();
  const uni = String(university || 'IIIT Delhi').trim();
  const loc = String(location || 'India').trim();
  const targetRole = String(role || 'Software Engineer').trim();

  const uniClause =
    uni.toLowerCase().includes('iiit')
      ? '("IIIT Delhi" OR "IIIT-Delhi" OR "IIITD" OR "Indraprastha Institute of Information Technology")'
      : `"${uni}"`;

  const personas = [
    {
      id: 'technical-recruiters',
      category: 'Technical Recruiters',
      title: `Technical & Engineering Recruiters at ${comp}`,
      description: `Source technical talent acquisition partners recruiting for SWE, AI/ML, and Backend pods at ${comp}.`,
      badge: 'Highest Reply Rate',
      query: `site:linkedin.com/in ("${comp}") ("Technical Recruiter" OR "Talent Acquisition" OR "Engineering Recruiter" OR "Tech Recruiter") ("${loc}" OR "Bengaluru" OR "India")`,
      linkedinKeywords: `${comp} Technical Recruiter ${loc}`,
    },
    {
      id: 'university-campus-recruiters',
      category: 'University / Campus Recruiters',
      title: `University, Early Careers & Campus Recruiters at ${comp}`,
      description: `Best contact point for Summer/Winter Internships, 2027 Batch New-Grad roles, and off-campus OA invites.`,
      badge: 'Best for Internships & 2027 Grad',
      query: `site:linkedin.com/in ("${comp}") ("University Recruiter" OR "Campus Recruiter" OR "Early Careers" OR "University Relations" OR "Emerging Talent" OR "Academic Relations")`,
      linkedinKeywords: `${comp} University Campus Recruiter Early Careers`,
    },
    {
      id: 'hiring-managers-eng-leaders',
      category: 'Hiring Managers & Eng Leaders',
      title: `Hiring Managers, Engineering Managers & AI/SWE Leads at ${comp}`,
      description: `Decision makers who own headcount and can directly fast-track your resume to an OA or technical screen.`,
      badge: 'Decision Makers',
      query: `site:linkedin.com/in ("${comp}") ("Engineering Manager" OR "Hiring Manager" OR "Head of AI" OR "Director of Engineering" OR "Staff Engineer" OR "Tech Lead") ("${loc}" OR "India")`,
      linkedinKeywords: `${comp} Engineering Manager AI ML ${loc}`,
    },
    {
      id: 'college-alumni',
      category: 'College Alumni',
      title: `${uni} Alumni Working at ${comp}`,
      description: `Warmest referral channel — fellow ${uni} alumni at ${comp} are 4x more likely to refer you inside the ATS portal.`,
      badge: 'Warmest Referral',
      query: `site:linkedin.com/in ("${comp}") ${uniClause} ("Software" OR "Engineer" OR "Machine Learning" OR "Data" OR "SDE" OR "Research")`,
      linkedinKeywords: `${comp} IIIT Delhi Software Engineer`,
    },
    {
      id: 'software-engineers',
      category: 'Software Engineers',
      title: `SDEs, AI/ML Engineers & Applied Scientists at ${comp}`,
      description: `Active engineers in your target role (${targetRole}) who can submit an employee referral in under 2 minutes.`,
      badge: 'Direct Portal Referral',
      query: `site:linkedin.com/in ("${comp}") ("${targetRole}" OR "Software Engineer" OR "Machine Learning Engineer" OR "AI Engineer" OR "SDE") ("${loc}" OR "Bengaluru" OR "Hyderabad")`,
      linkedinKeywords: `${comp} ${targetRole} ${loc}`,
    },
  ].map((p) => ({
    ...p,
    googleUrl: buildGoogleXrayUrl(p.query),
    linkedinUrl: buildLinkedinPeopleUrl(p.linkedinKeywords),
  }));

  return {
    company: comp,
    university: uni,
    location: loc,
    role: targetRole,
    personas,
    xrayLinks: personas,
  };
}

function generateOutreachTemplates({
  company = 'Databricks',
  roleTitle = 'AI Engineer / SWE Intern',
  roleType = 'Internship',
  jobUrl = '',
  jobId = '',
  contactName = 'there',
  contactRole = 'Senior Engineer',
  contactCategory = 'College Alumni',
  matchedSkills = [],
  profile = {},
} = {}) {
  const firstName = String(contactName || 'there').trim().split(' ')[0] || 'there';
  const comp = String(company || 'your company').trim();
  const role = String(roleTitle || 'Software / AI Engineer').trim();
  const isIntern = String(roleType).toLowerCase().includes('intern') || /\bintern\b/i.test(role);

  const studentName = profile.name || 'Danish Nazib Ansari';
  const studentEmail = profile.email || 'danish23180@iiitd.ac.in';
  const uniShort = 'IIIT-Delhi';
  const gradYear = profile.graduationYear || 2027;

  const topSkills =
    Array.isArray(matchedSkills) && matchedSkills.length >= 2
      ? matchedSkills.slice(0, 4).join(', ')
      : 'Python, PyTorch, LangGraph/RAG, C++, React/Node.js';

  const isAlumni = String(contactCategory).toLowerCase().includes('alumn');

  // 1. LinkedIn Connection Note (STRICTLY <= 300 chars!)
  let linkedinConnectNote = isAlumni
    ? `Hi ${firstName}, fellow ${uniShort} student here (CSB '${String(gradYear).slice(-2)}, 8.72 CGPA)! I'm applying for the ${role} role at ${comp}. Given my work in ${topSkills.slice(0, 45)}, I'd love to connect and seek your quick advice/referral!`
    : `Hi ${firstName}, I'm Danish, a CS & Biosciences undergrad at ${uniShort} (8.72 CGPA) working on ${topSkills.slice(0, 48)}. I spotted the ${role} opening at ${comp} and would love to connect with you!`;

  if (linkedinConnectNote.length > 295) {
    linkedinConnectNote = linkedinConnectNote.slice(0, 292).trim() + '...';
  }
  const charCount = linkedinConnectNote.length;

  const jobRefText = jobUrl
    ? `${role} (${jobUrl})`
    : jobId
    ? `${role} (Job ID: ${jobId})`
    : `${role} position`;

  const thirdPersonBlurb = `${studentName} is a final-year B.Tech Computer Science & Biosciences student at IIIT-Delhi (CGPA: 8.72, graduating ${gradYear}) with hands-on experience in ${topSkills}. Projects include a 12-agent equity research pipeline (LangGraph, RAG, MCP) and a full-stack MERN auction platform with real-time bidding, alongside deep learning research at IIIT-Delhi on 3D electric field prediction and retinal CNN models. ${studentName.split(' ')[0]} is applying for the ${role} role at ${comp}.`;

  // 2. Referral Request Message (with job link & 3rd-person referral portal blurb)
  const referralRequestMessage = `Hi ${firstName},

Thanks so much for connecting! ${
    isAlumni
      ? `It's always inspiring to see ${uniShort} alumni doing impactful engineering work at ${comp}.`
      : `I've been closely following ${comp}'s engineering work and would love to contribute to the team.`
  }

I noticed an open ${jobRefText} at ${comp} that strongly aligns with my background at ${uniShort} (B.Tech CSB, 8.72 CGPA, ${gradYear} grad):
• AI/ML & Agentic Systems: Built a 12-agent equity research and evaluation system (LangGraph, RAG, MCP); research at IIIT-Delhi on diffusion-based 3D electric field prediction and CNN models of the retina.
• Full-Stack & Core Stack: Built a MERN auction platform with real-time bidding (Socket.IO, JWT) and a job discovery platform (Python, MERN).

If you feel my profile is a strong match, would you be open to referring me in ${comp}'s referral portal? To make it effortless, I've included a copy-pasteable 3rd-person blurb below along with my resume link.

---
📋 **3rd-Person Blurb for Referral Portal:**
"${thirdPersonBlurb}"

🔗 **Target Role Link:** ${jobUrl || `[Insert ${comp} Job URL / Req ID]`}
📧 **Email:** ${studentEmail}
---

Totally understand if you're busy—appreciate your time and insights regardless!

Best regards,
${studentName}
B.Tech CSB, ${uniShort} (CGPA: 8.72)`;

  // 3. Recruiter Cold DM
  const recruiterColdDm = `Hi ${firstName},

Hope you're having a great week! I'm reaching out regarding the ${jobRefText} opening at ${comp}.

I'm a B.Tech Computer Science undergrad at ${uniShort} (${gradYear} batch, 8.72 CGPA) working with ${topSkills}. Recently, I:
1. Built a 12-agent equity research and evaluation system using LangGraph, RAG and MCP.
2. Worked on deep learning research at IIIT-Delhi: a conditional diffusion model for 3D electric fields, and dilated CNNs that closed 68% of the gap to the performance ceiling.
3. Built full-stack apps with React, Node.js, MongoDB and Socket.IO.

I've submitted my application${jobUrl ? ` (${jobUrl})` : ''} and attached my resume. I'd love to be considered for an Online Assessment or introductory screen for ${
    isIntern ? `${comp}'s internship cohort` : `this role`
  }.

Thank you for your time and consideration!

Warm regards,
${studentName}
${studentEmail} | ${uniShort}`;

  // 4. Hiring Manager Cold Email ({ subject, body })
  const hiringManagerColdEmail = {
    subject: `${uniShort} CS Researcher & Builder (8.72 CGPA) — ${role} at ${comp}`,
    body: `Hi ${firstName},

I've been following your team's engineering work at ${comp} and wanted to reach out directly regarding the ${role} role${jobUrl ? ` (${jobUrl})` : ''}.

I am a Computer Science & Biosciences undergraduate at ${uniShort} (CGPA: 8.72, graduating ${gradYear}) with deep hands-on experience across ${topSkills}:

• Agentic AI and RAG: built a 12-agent equity research and evaluation pipeline using LangGraph, RAG and Model Context Protocol (MCP).
• Deep learning and CV research at IIIT-Delhi: developing a conditional diffusion model for 3D electric field prediction and a YOLOv8 + ArcFace + FAISS recognition pipeline.
• Full-stack: built a MERN auction platform with real-time bidding, JWT and email OTP login, and rate-limited REST APIs.

If you have 5 minutes to review my resume or include me in the upcoming Online Assessment / technical interview loop, I would be deeply grateful.

Best regards,
${studentName}
B.Tech CSB, ${uniShort}
Email: ${studentEmail}`,
  };

  // 5. Follow-Up Message
  const followUpMessage = `Hi ${firstName},

Hope your week is going well! Wanted to send a quick, polite follow-up on my note from last week regarding the ${role} role at ${comp}${jobUrl ? ` (${jobUrl})` : ''}.

I'm still very interested in contributing to ${comp}. Please let me know if there's any additional information or code samples I can share!

Thanks again for your time,
${studentName}`;

  return {
    company: comp,
    roleTitle: role,
    roleType: isIntern ? 'Internship' : 'Full-Time',
    linkedinConnectNote,
    charCount,
    maxChars: 300,
    linkedinConnectNoteMeta: {
      text: linkedinConnectNote,
      charCount,
      maxChars: 300,
    },
    referralRequestMessage,
    thirdPersonBlurb,
    recruiterColdDm,
    hiringManagerColdEmail,
    followUpMessage,
  };
}

module.exports = {
  generateXrayLinks,
  generateOutreachTemplates,
};
