import { GUIDE_PATHS } from "./routes";
import type { FaqEntry } from "./schema";

/**
 * FAQ text for the guide pages. The visible FAQ list and the FAQPage JSON-LD both read from here, so they cannot differ.
 * Keep answers plain text (no markup).
 */
export const FAQS: Record<string, readonly FaqEntry[]> = {
  [GUIDE_PATHS.timeTable]: [
    {
      question: "When does the Maharashtra SSC board exam 2027 start?",
      answer:
        "Written papers start on Monday 15 February 2027 with the First Language paper and end on Monday 15 March 2027 with Geography.",
    },
    {
      question: "When are the SSC 2027 practical and oral exams?",
      answer:
        "Practical, oral, graded and internal assessments run from 28 January to 13 February 2027 at your school, before the written papers begin.",
    },
    {
      question: "What are the SSC 2027 exam timings?",
      answer:
        "The morning shift is 11:00 AM to 2:00 PM and the afternoon shift is 3:00 PM to 6:00 PM. Almost every paper is in the morning. Check your Hall Ticket for the exact time of each paper.",
    },
    {
      question: "When will the SSC hall ticket 2027 be released?",
      answer:
        "The Board sends SSC hall tickets to schools, usually in January. Collect yours from your school. This page will be updated when the Board announces the date.",
    },
    {
      question: "Where can I download the official SSC 2027 time table PDF?",
      answer:
        'On mahahsscboard.in, under Latest Notifications, in the notice dated 07/11/2026 titled "Time Table - Secondary School Certificate Examination Feb-March 2027 (Std. 10th - SSC)".',
    },
    {
      question: "Is this the official time table?",
      answer:
        "No. This is an independent summary of the Board's published time table. Always confirm dates with your school's printed time table and your Hall Ticket.",
    },
  ],
  [GUIDE_PATHS.studyPlan]: [
    {
      question: "Is 60 days enough to prepare for the SSC board exam?",
      answer:
        "Yes, for most students, if school has covered most chapters. Use the first two to three weeks to finish pending chapters, then do two revision rounds and timed papers before 15 February.",
    },
    {
      question: "How many hours should a Class 10 student study daily in the last two months?",
      answer:
        "Two to three 45-minute sessions on school days and four to six on holidays is enough for most students. That is 12 to 25 sessions a week. Completing the planned sessions matters more than counting hours.",
    },
    {
      question: "Which subject should I start with?",
      answer:
        "Start with pending chapters in Maths and Science, because they need the most practice. Languages get their focused practice from late January, close to their papers in mid-February.",
    },
    {
      question: "What if I miss a day of my timetable?",
      answer:
        "Do not try to make it up. Continue with today's sessions and add the missed chapter to Sunday's planning for next week.",
    },
    {
      question: "Is there a Semi-English version for students who study Maths and Science in English?",
      answer:
        "Yes. The PHIXL planner comes in a Marathi Medium edition and a Semi-English Medium edition. Both are included in one purchase and share the same exam dates. The Semi-English edition uses English Maths and Science labels, with Marathi notes for parents.",
    },
    {
      question: "Should I make my own timetable or use a ready one?",
      answer:
        "Either works if it gives fixed daily sessions and a weekly review. A ready plan saves the time and arguments spent deciding what to study each evening.",
    },
  ],
  [GUIDE_PATHS.papers]: [
    {
      question: "Where can I get Maharashtra SSC question papers with answers?",
      answer:
        "Use papers the Board publishes on mahahsscboard.in, your school's prelim and unit-test papers with the teacher's answer key, and the exercises in your Balbharati textbooks.",
    },
    {
      question: "How many question papers should I solve before the SSC board exam?",
      answer:
        "Aim for at least three timed papers for each written paper, about 27 in total, between early January and mid-February.",
    },
    {
      question: "When should I start solving papers?",
      answer:
        "After your first revision of a subject. Start Maths in the first week of January, Science in the second, Social Science in the third, and languages from late January.",
    },
    {
      question: "Should I time myself while solving papers?",
      answer: "Yes. Sit the full paper at 11:00 AM on weekends, because most SSC papers start then, and stop when time is up.",
    },
    {
      question: "Does the PHIXL planner include question papers?",
      answer:
        "No. It is a day-by-day schedule that tells you when to solve which paper and gives you a mistake log. Use it with your textbooks and school or Board papers.",
    },
  ],
  [GUIDE_PATHS.marathi]: [
    {
      question: "दहावीची बोर्ड परीक्षा 2027 कधी सुरू होणार आहे?",
      answer:
        "लेखी परीक्षा सोमवार, 15 फेब्रुवारी 2027 रोजी प्रथम भाषेच्या पेपरने सुरू होते आणि सोमवार, 15 मार्च 2027 रोजी भूगोलाच्या पेपरने संपते.",
    },
    {
      question: "दहावीच्या प्रात्यक्षिक आणि तोंडी परीक्षा कधी आहेत?",
      answer:
        "प्रात्यक्षिक, तोंडी परीक्षा आणि अंतर्गत मूल्यमापन 28 जानेवारी ते 13 फेब्रुवारी 2027 दरम्यान तुमच्या शाळेत होते.",
    },
    {
      question: "दहावीच्या पेपरची वेळ काय आहे?",
      answer:
        "सकाळचे सत्र 11:00 ते 2:00 आणि दुपारचे सत्र 3:00 ते 6:00. जवळपास सर्व पेपर सकाळच्या सत्रात आहेत. प्रत्येक पेपरची अचूक वेळ हॉल तिकिटावर पाहा.",
    },
    {
      question: "दहावीसाठी रोज किती तास अभ्यास करावा?",
      answer:
        "शाळेच्या दिवशी 45 मिनिटांची 2 ते 3 सत्रे आणि सुट्टीच्या दिवशी 4 ते 6 सत्रे बहुतेक विद्यार्थ्यांना पुरेशी असतात. तास मोजण्यापेक्षा ठरवलेली सत्रे पूर्ण झाली का, ते पाहा.",
    },
    {
      question: "आता सुरू केले तर उशीर झाला का?",
      answer: "नाही. कोणत्याही दिवशी सुरू करा. चालू आठवड्याच्या नियोजनापासून सुरुवात करा. मागे राहिलेले आठवडे भरून काढायची गरज नाही.",
    },
    {
      question: "गणित आणि विज्ञान इंग्रजीतून शिकणाऱ्या Semi-English विद्यार्थ्यांसाठी आवृत्ती आहे का?",
      answer:
        "होय. PHIXL प्लॅनरची मराठी माध्यम आणि Semi-English माध्यम अशा दोन्ही आवृत्त्या एकाच खरेदीत मिळतात. परीक्षेच्या तारखा सारख्याच आहेत. Semi-English आवृत्तीत गणित व विज्ञानाची नावे इंग्रजीत असून पालकांसाठी मराठी अर्थ दिले आहेत.",
    },
    {
      question: "हे वेळापत्रक अधिकृत आहे का?",
      answer:
        "नाही. हे पान बोर्डाने 7 नोव्हेंबर 2026 रोजी प्रसिद्ध केलेल्या वेळापत्रकावर आधारित स्वतंत्र माहिती आहे. अंतिम तारखा शाळेचे छापील वेळापत्रक आणि हॉल तिकिटावरून तपासा.",
    },
  ],
  [GUIDE_PATHS.gapDays]: [
    {
      question: "How many gap days are there between SSC 2027 papers?",
      answer:
        "For Marathi-medium students, 20 days on the Hindi path (A) and the Sanskrit path (B), and 19 days on the composite path (C), between 15 February and 15 March 2027.",
    },
    {
      question: "Which SSC 2027 paper has the longest gap before it?",
      answer:
        "On the Sanskrit path, Algebra on 2 March has 7 gap days before it (23 February to 1 March). On the Hindi path, English on 22 February has 6 gap days after the Marathi paper.",
    },
    {
      question: "What should I study on a gap day?",
      answer:
        "Spend most of the day on the next paper: two sessions of revision, one timed practice session and one session on your mistakes. Keep the evening for rest and getting your bag ready.",
    },
    {
      question: "How should I use a single day between two papers?",
      answer:
        "Keep it light: revise formulas, diagrams and key answers for the next paper, and sleep early. Do not start new topics.",
    },
    {
      question: "My subjects are different. How do I work out my gap days?",
      answer:
        "List your papers from your Hall Ticket in date order and count the days between them. The Board's full time table is on the SSC 2027 time table page.",
    },
  ],
};
