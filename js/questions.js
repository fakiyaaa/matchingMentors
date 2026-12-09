/**
 * The questionnaire. Mentees and mentors answer the same option lists
 * (worded for each side) so that matching is a plain overlap of answers.
 */
const QUESTIONS = [
  {
    id: 'name', type: 'text', required: true,
    label: 'Your name',
  },
  {
    id: 'contactMethod', type: 'multi', required: true, other: false,
    label: 'Where would you like to be contacted?',
    options: ['Email', 'Telegram', 'Instagram'],
  },
  {
    id: 'contact', type: 'contacts', required: true,
    label: 'Your email or username',
    labelByMethod: { Email: 'Your email', Telegram: 'Your Telegram username', Instagram: 'Your Instagram username' },
    hint: 'Shown only to your coordinator and the person you match with.',
  },
  {
    id: 'city', type: 'single', required: true, other: true,
    label: {
      mentee: 'Where will you be this semester?',
      mentor: 'Which city are you in this semester?',
    },
    options: ['San Francisco', 'Seoul', 'Hyderabad', 'Berlin', 'Buenos Aires', 'London', 'Taipei'],
  },
  {
    id: 'support', type: 'multi', required: true, other: true,
    label: {
      mentee: 'What do you hope a mentor helps with?',
      mentor: 'What can you help with?',
    },
    options: [
      'Settling into the city',
      'Visa and paperwork',
      'Coursework',
      'Choosing a major',
      'Making friends',
      'Internships and careers',
      'Wellbeing and homesickness',
      'Time management',
    ],
  },
  {
    id: 'majors', type: 'multi', other: false,
    label: {
      mentee: 'Majors you are considering',
      mentor: 'Your major',
    },
    options: ['Arts and Humanities', 'Business', 'Computational Sciences', 'Natural Sciences', 'Social Sciences', 'Undecided'],
  },
  {
    id: 'languages', type: 'multi', other: true,
    label: 'Languages you speak',
    options: ['English', 'Spanish', 'Mandarin', 'Korean', 'Hindi', 'Russian', 'Arabic', 'French', 'Portuguese', 'German'],
  },
  {
    id: 'interests', type: 'multi', other: true,
    label: 'Interests outside class',
    options: ['Sports', 'Music', 'Art and design', 'Startups', 'Research', 'Gaming', 'Cooking', 'Outdoors', 'Film', 'Writing', 'Volunteering'],
  },
  {
    id: 'frequency', type: 'single', other: false,
    label: 'How often would you like to meet?',
    options: ['Weekly', 'Every two weeks', 'Monthly', 'When something comes up'],
  },
  {
    id: 'format', type: 'multi', other: false,
    label: 'How would you like to meet?',
    options: ['In person', 'Video call', 'Messaging'],
  },
  {
    id: 'capacity', type: 'single', required: true, other: false, roles: ['mentor'],
    label: 'How many mentees can you take?',
    options: ['1', '2', '3'],
  },
  {
    id: 'note', type: 'textarea',
    label: {
      mentee: 'Anything else your mentor should know?',
      mentor: 'A few words for mentees',
    },
  },
];

if (typeof module !== 'undefined') module.exports = { QUESTIONS };
