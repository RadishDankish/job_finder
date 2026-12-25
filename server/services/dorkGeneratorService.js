function buildSearchEngineUrls(query, recency = 'w') {
  const encoded = encodeURIComponent(query);
  // Google tbs param: qdr:h (hour), qdr:d (24h), qdr:w (week), qdr:m (month)
  const validRecency = ['h', 'd', 'w', 'm'].includes(recency) ? recency : 'w';
  const googleUrl = `https://www.google.com/search?q=${encoded}&tbs=qdr:${validRecency}`;

  // DuckDuckGo df param: d (day), w (week), m (month)
  const ddgTime = validRecency === 'h' || validRecency === 'd' ? 'd' : validRecency === 'm' ? 'm' : 'w';
  const duckDuckGoUrl = `https://duckduckgo.com/?q=${encoded}&df=${ddgTime}`;

  // Brave search tf param: pd (past day), pw (past week), pm (past month)
  const braveTime = validRecency === 'h' || validRecency === 'd' ? 'pd' : validRecency === 'm' ? 'pm' : 'pw';
  const braveUrl = `https://search.brave.com/search?q=${encoded}&tf=${braveTime}`;

  const linkedinUrl = `https://www.linkedin.com/search/results/content/?keywords=${encoded}&sortBy=%22date_posted%22`;

  return {
    googleUrl,
    duckDuckGoUrl,
    braveUrl,
    linkedinUrl,
  };
}

function generateDorks({
  roleType = 'Internship',
  skills = 'Python, PyTorch, React',
  location = 'India',
  recency = 'w',
} = {}) {
  const isIntern = String(roleType).toLowerCase().includes('intern');
  const skillList = Array.isArray(skills)
    ? skills
    : String(skills || 'Python, PyTorch, React')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

  const primarySkills = skillList.slice(0, 3);
  const skillOrClause =
    primarySkills.length > 0
      ? `(${primarySkills.map((s) => `"${s}"`).join(' OR ')})`
      : '("Python" OR "Machine Learning" OR "React" OR "C++")';

  const loc = String(location || 'India').trim();
  const locClause =
    loc.toLowerCase() === 'india'
      ? '("India" OR "Bengaluru" OR "Bangalore" OR "Hyderabad" OR "Gurugram" OR "Noida" OR "Delhi" OR "Pune" OR "Mumbai" OR "Remote")'
      : `("${loc}" OR "Remote")`;

  const roleClause = isIntern
    ? '("Intern" OR "Internship" OR "Summer Intern" OR "Winter Intern" OR "Research Intern" OR "SDE Intern" OR "ML Intern")'
    : '("Software Engineer" OR "SDE" OR "AI Engineer" OR "Machine Learning Engineer" OR "New Grad" OR "Fresher" OR "2027" OR "2026")';

  const cards = [
    // Category 1: ATS Direct: Greenhouse / Lever / Ashby
    {
      id: 'ats-direct-greenhouse-lever-ashby',
      category: 'ATS Direct: Greenhouse / Lever / Ashby',
      title: `Greenhouse, Lever & Ashby Direct ${isIntern ? 'Internship' : 'Full-Time / New-Grad'} Boards`,
      description:
        'Directly indexes unadvertised postings on Greenhouse, Lever, and Ashby before they syndicate to job aggregators.',
      roleType: isIntern ? 'Internship' : 'Full-Time',
      query: `(site:boards.greenhouse.io OR site:job-boards.greenhouse.io OR site:jobs.lever.co OR site:jobs.ashbyhq.com) ${roleClause} ${skillOrClause} ${locClause}`,
      tags: ['Greenhouse', 'Lever', 'Ashby', 'Tier-1 Product'],
    },
    {
      id: 'ats-direct-ai-ml',
      category: 'ATS Direct: Greenhouse / Lever / Ashby',
      title: `AI / ML / GenAI ${isIntern ? 'Internships' : 'Engineering Roles'} on Modern ATS`,
      description:
        'Targets AI Engineer, LLM/RAG and ML roles at high-CTC product companies.',
      roleType: isIntern ? 'Internship' : 'Full-Time',
      query: `(site:boards.greenhouse.io OR site:jobs.lever.co OR site:jobs.ashbyhq.com) ("AI" OR "Machine Learning" OR "Deep Learning" OR "Generative AI" OR "RAG") ${
        isIntern ? '("Intern" OR "Internship" OR "2027")' : '("Engineer" OR "Researcher" OR "New Grad")'
      } ${locClause}`,
      tags: ['AI/ML', 'GenAI', '60+ LPA Targets'],
    },

    // Category 2: Enterprise ATS: Workday / SmartRecruiters / Workable
    {
      id: 'enterprise-ats-workday-sr',
      category: 'Enterprise ATS: Workday / SmartRecruiters / Workable',
      title: `Workday, SmartRecruiters & Workable ${isIntern ? 'Campus Internships' : 'Fresher & SDE Openings'}`,
      description:
        'Surfaces MNC & enterprise engineering requisitions on MyWorkdayJobs, SmartRecruiters, and Workable.',
      roleType: isIntern ? 'Internship' : 'Full-Time',
      query: `(site:myworkdayjobs.com OR site:jobs.smartrecruiters.com OR site:apply.workable.com) ${roleClause} ${skillOrClause} ${locClause}`,
      tags: ['Workday', 'SmartRecruiters', 'Workable', 'MNCs'],
    },

    // Category 3: LinkedIn Direct Hiring Posts (#hiring)
    {
      id: 'linkedin-hiring-posts',
      category: 'LinkedIn Direct Hiring Posts (#hiring)',
      title: `Engineering Managers & Founders Posting "#hiring" for ${isIntern ? 'Interns' : 'SDE / AI Engineers'}`,
      description:
        'Finds real-time LinkedIn posts from Hiring Managers, CTOs, and Talent Leads sharing direct email/form applications.',
      roleType: isIntern ? 'Internship' : 'Full-Time',
      query: `site:linkedin.com/posts ("#hiring" OR "we are hiring" OR "hiring interns" OR "looking for") ${roleClause} ${skillOrClause} ${locClause}`,
      tags: ['LinkedIn Posts', 'Direct HM Email', 'High Conversion'],
    },
    {
      id: 'linkedin-google-forms-referrals',
      category: 'LinkedIn Direct Hiring Posts (#hiring)',
      title: `Direct Google Forms / Notion Hiring Links on LinkedIn (${isIntern ? 'Stipend Internships' : 'Immediate SDE/AI'})`,
      description:
        'Uncovers viral hiring posts containing Google Forms, Typeforms, or Notion job boards with zero ATS black-hole delay.',
      roleType: isIntern ? 'Internship' : 'Full-Time',
      query: `site:linkedin.com/posts ("forms.gle" OR "docs.google.com/forms" OR "notion.site" OR "send your resume") ${roleClause} ${locClause}`,
      tags: ['Google Forms', 'Fast-Track', 'Zero-ATS'],
    },

    // Category 4: Startups: YC Work at a Startup & Wellfound
    {
      id: 'startups-yc-wellfound',
      category: 'Startups: YC Work at a Startup & Wellfound',
      title: `Y Combinator & Wellfound High-Growth Startup ${isIntern ? 'Internships' : 'Founding / Core Roles'}`,
      description:
        'Searches Y Combinator Work at a Startup, Wellfound (AngelList), and Dover boards for high-equity & remote-friendly roles.',
      roleType: isIntern ? 'Internship' : 'Full-Time',
      query: `(site:workatastartup.com OR site:wellfound.com/jobs OR site:app.dover.com) ${roleClause} ${skillOrClause} (${locClause} OR "Remote")`,
      tags: ['Y Combinator', 'Wellfound', 'Dover', 'High PPO / Equity'],
    },

    // Category 5: India High-CTC Product & Internship Portals
    {
      id: 'india-high-ctc-portals',
      category: 'India High-CTC Product & Internship Portals',
      title: `India High-CTC Product Portals (Instahyre, Cutshort, Unstop, Rippling)`,
      description:
        'Targets verified Indian product engineering portals, Rippling ATS, and campus hackathons/hiring challenges.',
      roleType: isIntern ? 'Internship' : 'Full-Time',
      query: `(site:instahyre.com OR site:cutshort.io OR site:unstop.com OR site:ats.rippling.com) ${roleClause} ${skillOrClause} ${locClause}`,
      tags: ['Instahyre', 'Cutshort', 'Unstop', 'Rippling', 'India Tech'],
    },
  ].map((card) => ({
    ...card,
    ...buildSearchEngineUrls(card.query, recency),
  }));

  // Group by category as well
  const categoriesMap = new Map();
  for (const card of cards) {
    if (!categoriesMap.has(card.category)) {
      categoriesMap.set(card.category, []);
    }
    categoriesMap.get(card.category).push(card);
  }

  const categories = Array.from(categoriesMap.entries()).map(([category, items]) => ({
    category,
    items,
  }));

  return {
    filters: { roleType: isIntern ? 'Internship' : 'Full-Time', skills: skillList, location: loc, recency },
    cards,
    dorks: cards,
    categories,
  };
}

module.exports = {
  generateDorks,
};
