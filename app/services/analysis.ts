import { GoogleGenerativeAI } from "@google/generative-ai";

interface AnalysisSection {
  summary: string;
  recommendations: string;
  score?: number;

  technicalSkills?: {
    programmingLanguages: string[];
    frontend: string[];
    backend: string[];
    databases: string[];
    tools: string[];
  };

  strengths?: string[];
  missingSkills?: string[];
}

interface AnalysisResult {
  skills: AnalysisSection;
  experience: AnalysisSection;
  education: AnalysisSection;
  overallScore: number;
}

// Simplified prompts that return markdown instead of JSON
const ANALYSIS_PROMPTS = {
 skills: (content: string, jobRole: string) => `
Analyze the resume for a ${jobRole} role.

Return ONLY valid JSON.

IMPORTANT:
- score must be an INTEGER between 0 and 100.
- 0 = very poor fit
- 50 = average fit
- 100 = excellent fit


{
  "technicalSkills": {
    "programmingLanguages": [],
    "frontend": [],
    "backend": [],
    "databases": [],
    "tools": []
  },
  "strengths": [],
  "missingSkills": [],
  "recommendations": [],
  "score": 0
}

Resume:
${content}
`,

  experience: (content: string, jobRole: string) => `
    Analyze the professional experience for a ${jobRole} position. Include:
    1. Relevance of past roles
    2. Key achievements
    3. Areas for improvement
    4. Suggestions to better present experience
    
    Format the response in markdown with clear sections.
    
    CV Content: ${content}`,

  education: (content: string, jobRole: string) => `
    Analyze the education section for a ${jobRole} position. Include:
    1. Relevance of qualifications
    2. Notable achievements
    3. Recommended additional certifications
    
    Format the response in markdown with clear sections.
    
    CV Content: ${content}`,
};

export async function analyzeCVContent(
  content: string,
  jobRole: string,
  genAI: GoogleGenerativeAI
) {
  console.log(content);
  const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

  try {
    // Helper function to process each analysis with retries
    const analyzeSection = async (
      prompt: string,
      retries = 3
    ): Promise<string> => {
      try {
        const result = await model.generateContent([prompt]);
        return result.response.text();
      } catch (error) {
        if (retries > 0 && (error as any).code === 429) {
          const waitTime = Math.pow(2, 3 - retries) * 1000;
          await new Promise((resolve) => setTimeout(resolve, waitTime));
          return analyzeSection(prompt, retries - 1);
        }
        throw error;
      }
    };

    // Analyze each section
    const [skillsAnalysis, experienceAnalysis, educationAnalysis] =
      await Promise.all([
        analyzeSection(ANALYSIS_PROMPTS.skills(content, jobRole)),
        analyzeSection(ANALYSIS_PROMPTS.experience(content, jobRole)),
        analyzeSection(ANALYSIS_PROMPTS.education(content, jobRole)),
      ]);
      let skillsData;

console.log("SKILLS ANALYSIS:");
console.log(skillsAnalysis);

// Remove markdown code fences if Gemini wraps JSON
const cleanedSkillsAnalysis = skillsAnalysis
  .replace(/```json/g, "")
  .replace(/```/g, "")
  .trim();

try {
  skillsData = JSON.parse(cleanedSkillsAnalysis);

  console.log("PARSED SKILLS DATA:");
  console.log(skillsData);

  // ===== SCORE SAFETY CHECK =====
  if (typeof skillsData.score === "number" && skillsData.score <= 10) {
    skillsData.score = skillsData.score * 10;
  }

  if (skillsData.score > 100) {
    skillsData.score = 100;
  }

  if (skillsData.score < 0) {
    skillsData.score = 0;
  }

  console.log("FIXED SCORE:", skillsData.score);

} catch (err) {
  console.error("JSON Parse Error:", err);

  skillsData = {
    technicalSkills: {
      programmingLanguages: [],
      frontend: [],
      backend: [],
      databases: [],
      tools: [],
    },
    strengths: [],
    missingSkills: [],
    recommendations: [],
    score: 50,
  };
}

    // Calculate simple scores based on content length and keyword presence
    const calculateScore = (content: string): number => {
      const keywords = ["excellent", "strong", "impressive", "good"];
      const score = keywords.reduce(
        (acc, word) => acc + (content.toLowerCase().includes(word) ? 5 : 0),
        50
      );
      return Math.min(100, Math.max(0, score));
    };

    const result: AnalysisResult = {
      skills: {
        summary: skillsAnalysis,
        technicalSkills: skillsData.technicalSkills,
        strengths: skillsData.strengths,
        missingSkills: skillsData.missingSkills,
        recommendations: Array.isArray(skillsData.recommendations)
        ? skillsData.recommendations.join("\n")
        : "",
        score: skillsData.score
},
      experience: {
        summary: experienceAnalysis,
        recommendations: extractRecommendations(experienceAnalysis),
        score: calculateScore(experienceAnalysis),
      },
      education: {
        summary: educationAnalysis,
        recommendations: extractRecommendations(educationAnalysis),
        score: calculateScore(educationAnalysis),
      },
      overallScore: 0,
    };
console.log("Skills Score:", result.skills.score);
console.log("Experience Score:", result.experience.score);
console.log("Education Score:", result.education.score);
    // Calculate overall score
    result.overallScore = Math.round(
        (result.skills.score || 0) * 0.4 +
        (result.experience.score || 0) * 0.4 +
        (result.education.score || 0) * 0.2
      );
    console.log("FINAL RESULT:");
console.log(result);

    return {
      success: true,
      analysis: result,
    };
  } catch (error) {
    console.error("Error analyzing CV:", error);
    return {
      success: false,
      message:
        "An error occurred while analyzing the CV. Please try again later.",
      error: (error as Error).message,
    };
  }
}

function extractRecommendations(content: string): string {
  const recommendationsSection =
    content.split("4.")[1] || content.split("Suggestions")[1] || "";
  return (
    recommendationsSection.trim() || "No specific recommendations provided."
  );
}