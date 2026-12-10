# Fullstack Technical Challenge — Customer Churn Dashboard

Build a production-quality customer churn management platform for a SaaS company.

## Tech Stack

- **Frontend:** React + TypeScript.
- **Backend:** Express.js + TypeScript.
- **Database:** PostgreSQL.
- **Architecture:** Monorepo with shared types and utilities.

## Functional Requirements

- Analytics dashboard displaying churn rate, MRR, active customers, revenue loss, and at-risk customers.
- Interactive charts with historical trends, date ranges, and dynamic filtering.
- Customer management with server-side pagination, searching, sorting, and filtering.
- Customer detail pages with subscription history, activity, payments, and internal notes.
- A rule-based churn risk scoring engine using customer activity, failed payments, subscription downgrades, and other relevant indicators.
- All metrics must be calculated from actual database records, not hardcoded values.

## UI/UX Requirements

- Deliver an outstanding, visually polished, modern SaaS interface. The frontend should stand out and look like a real commercial product, not a generic admin template.
- Everything must be reactive, interactive, and fully functional.
- Changes must propagate across relevant views without requiring page reloads.
- Include smooth transitions, loading skeletons, meaningful empty states, error handling, and responsive layouts.
- Pay particular attention to typography, spacing, visual hierarchy, consistency, and data visualization.

## Engineering Requirements

- Prioritize performance, efficiency, scalability, and maintainability.
- Use efficient database queries, appropriate indexes, and server-side aggregation.
- Avoid unnecessary requests, redundant computations, excessive re-renders, and N+1 queries.
- Implement proper input validation, error handling, and separation of concerns.
- Seed the database with realistic, diverse test data: at least 1,000 customers and 12 months of historical activity, subscriptions, payments, and cancellations.
- Include automated tests covering critical business logic and API endpoints.
- Provide database migrations, Docker Compose, and clear setup instructions.

## Acceptance Criteria

The final application must be fully functional end-to-end, visually impressive, performant, and populated with meaningful test data.

Every visible button, filter, chart, and interaction must work. Do not leave placeholders, mock implementations, unfinished features, or TODOs.

You have full autonomy over implementation details, additional features, libraries, and architectural decisions. Verify the application thoroughly before considering the task complete.
