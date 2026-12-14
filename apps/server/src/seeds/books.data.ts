import type { BookFormat, Category } from '@library/shared';

export const demoBooks: Array<{
  seedKey: string;
  title: string;
  author: string;
  description: string;
  category: Category;
  formats: { format: BookFormat; totalCopies: number }[];
}> = [
  {
    seedKey: 'demo-01',
    title: 'The Lantern Road',
    author: 'Mira Vale',
    category: 'Fiction',
    description: 'A traveler follows mysterious lanterns.',
    formats: [
      {
        format: 'Hardcover',
        totalCopies: 3,
      },
      {
        format: 'Paperback',
        totalCopies: 5,
      },
    ],
  },
  {
    seedKey: 'demo-02',
    title: 'Ocean of Letters',
    author: 'Arin Wells',
    category: 'Fiction',
    description: 'Letters connect two distant towns.',
    formats: [
      {
        format: 'Paperback',
        totalCopies: 4,
      },
      {
        format: 'E-Book',
        totalCopies: 3,
      },
    ],
  },
  {
    seedKey: 'demo-03',
    title: 'The Clock Garden',
    author: 'Nila Hart',
    category: 'Fiction',
    description: 'A gardener discovers a clockwork secret.',
    formats: [
      {
        format: 'Hardcover',
        totalCopies: 2,
      },
    ],
  },
  {
    seedKey: 'demo-04',
    title: 'Winter Map',
    author: 'Rowan Ash',
    category: 'Fiction',
    description: 'A lost map changes a mountain journey.',
    formats: [
      {
        format: 'Paperback',
        totalCopies: 0,
      },
    ],
  },
  {
    seedKey: 'demo-05',
    title: 'City of Small Wonders',
    author: 'Lio Moss',
    category: 'Fiction',
    description: 'Everyday objects reveal unexpected magic.',
    formats: [
      {
        format: 'Hardcover',
        totalCopies: 1,
      },
      {
        format: 'E-Book',
        totalCopies: 4,
      },
    ],
  },
  {
    seedKey: 'demo-06',
    title: 'A Life in Motion',
    author: 'Eva Stone',
    category: 'Non-Fiction',
    description: 'A fictional biography of a resilient runner.',
    formats: [
      {
        format: 'Paperback',
        totalCopies: 5,
      },
    ],
  },
  {
    seedKey: 'demo-07',
    title: 'Everyday Focus',
    author: 'Noah Reed',
    category: 'Non-Fiction',
    description: 'Practical habits for focused work.',
    formats: [
      {
        format: 'Paperback',
        totalCopies: 4,
      },
      {
        format: 'E-Book',
        totalCopies: 2,
      },
    ],
  },
  {
    seedKey: 'demo-08',
    title: 'The Quiet Coast',
    author: 'Hana Brook',
    category: 'Non-Fiction',
    description: 'An introduction to coastal ecosystems.',
    formats: [
      {
        format: 'Hardcover',
        totalCopies: 3,
      },
    ],
  },
  {
    seedKey: 'demo-09',
    title: 'Better Conversations',
    author: 'Theo Lane',
    category: 'Non-Fiction',
    description: 'Simple ways to listen and communicate.',
    formats: [
      {
        format: 'E-Book',
        totalCopies: 6,
      },
    ],
  },
  {
    seedKey: 'demo-10',
    title: 'Small Steps, Big Days',
    author: 'Sana Gray',
    category: 'Non-Fiction',
    description: 'A guide to building daily habits.',
    formats: [
      {
        format: 'Paperback',
        totalCopies: 2,
      },
    ],
  },
  {
    seedKey: 'demo-11',
    title: 'Foundations of Computing',
    author: 'Ada Rivers',
    category: 'Academic',
    description: 'An introductory computing textbook.',
    formats: [
      {
        format: 'Hardcover',
        totalCopies: 4,
      },
      {
        format: 'Paperback',
        totalCopies: 3,
      },
    ],
  },
  {
    seedKey: 'demo-12',
    title: 'Practical Mathematics',
    author: 'Eli Cross',
    category: 'Academic',
    description: 'Exercises for basic algebra.',
    formats: [
      {
        format: 'Paperback',
        totalCopies: 5,
      },
    ],
  },
  {
    seedKey: 'demo-13',
    title: 'Exploring Biology',
    author: 'Mina Frost',
    category: 'Academic',
    description: 'Cell biology and living systems.',
    formats: [
      {
        format: 'Hardcover',
        totalCopies: 2,
      },
      {
        format: 'E-Book',
        totalCopies: 3,
      },
    ],
  },
  {
    seedKey: 'demo-14',
    title: 'Data and Decisions',
    author: 'Sam Alder',
    category: 'Academic',
    description: 'An introduction to statistics.',
    formats: [
      {
        format: 'E-Book',
        totalCopies: 4,
      },
    ],
  },
  {
    seedKey: 'demo-15',
    title: 'Introduction to Web Systems',
    author: 'Isha Chen',
    category: 'Academic',
    description: 'Web architecture and networking basics.',
    formats: [
      {
        format: 'Paperback',
        totalCopies: 2,
      },
      {
        format: 'Hardcover',
        totalCopies: 0,
      },
    ],
  },
  {
    seedKey: 'demo-16',
    title: 'Rocket Pals',
    author: 'Kian Blue',
    category: 'Comics',
    description: 'Two friends explore imaginary planets.',
    formats: [
      {
        format: 'Paperback',
        totalCopies: 5,
      },
    ],
  },
  {
    seedKey: 'demo-17',
    title: 'The Tiny Detective',
    author: 'Ria North',
    category: 'Comics',
    description: 'A young detective solves neighborhood puzzles.',
    formats: [
      {
        format: 'Hardcover',
        totalCopies: 2,
      },
      {
        format: 'Paperback',
        totalCopies: 3,
      },
    ],
  },
  {
    seedKey: 'demo-18',
    title: 'Moonlight Robots',
    author: 'Max Pine',
    category: 'Comics',
    description: 'Robots search for a missing moonstone.',
    formats: [
      {
        format: 'E-Book',
        totalCopies: 3,
      },
    ],
  },
  {
    seedKey: 'demo-19',
    title: 'Cloud Crew',
    author: 'Tia Finch',
    category: 'Comics',
    description: 'A team rescues drifting cloud creatures.',
    formats: [
      {
        format: 'Paperback',
        totalCopies: 0,
      },
      {
        format: 'E-Book',
        totalCopies: 2,
      },
    ],
  },
  {
    seedKey: 'demo-20',
    title: 'The Paper Hero',
    author: 'Ben Hill',
    category: 'Comics',
    description: 'A comic hero learns the value of teamwork.',
    formats: [
      {
        format: 'Paperback',
        totalCopies: 4,
      },
    ],
  },
];
