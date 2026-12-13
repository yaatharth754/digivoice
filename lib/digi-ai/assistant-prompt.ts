export const BUTLER_NAME = "Digi"

export const BUTLER_GREETING =
  "Namaste. Boliye — sales, stock, ya customer ka koi bhi sawaal."

export interface QuickPrompt {
  label: string
  text: string
  language: "en" | "hi" | "hinglish"
}

/**
 * Small, safe starting points shown in the Digi AI sheet. They only ask for
 * information or open a confirmation; none of them change data silently.
 */
export const QUICK_PROMPTS: QuickPrompt[] = [
  {
    label: "Aaj ki sale",
    text: "Aaj kitni sale hui?",
    language: "hinglish",
  },
  {
    label: "Aaj ka profit",
    text: "Aaj kitna profit hua?",
    language: "hinglish",
  },
  {
    label: "Low stock",
    text: "Low stock wale products dikhao",
    language: "hinglish",
  },
  {
    label: "Customer dues",
    text: "Pending payments dikhao",
    language: "hinglish",
  },
  {
    label: "Pending work",
    text: "Aaj ka pending kaam aur urgent orders batao.",
    language: "hinglish",
  },
  {
    label: "Business summary",
    text: "आज का हिसाब दिखाओ",
    language: "hi",
  },
]

export const EXAMPLE_UTTERANCES = [
  "Aaj ki sale batao",
  "Do kilo chawal ka stock check karo",
  "Anil ka kitna paisa baaki hai?",
  "Bill generate karo Meera ke liye",
  "Record five hundred rupees cash from Anil",
  "Which items are low on stock?",
]
