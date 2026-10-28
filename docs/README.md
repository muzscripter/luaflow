# ShipLua documents

ShipLua was called LuaFlow during early development; the design documents below keep that name.

## Operations

- [Founder setup](FOUNDER_SETUP.md): accounts, domain, business and approvals
- [Company setup](COMPANY_SETUP.md): Florida LLC, EIN, annual report and sales tax
- [Launch readiness](LAUNCH_READINESS.md): what is verified and what blocks the beta
- [Deployment setup](DEPLOYMENT_SETUP.md): hosting, domain move, rollback and backups
- [GitHub security](GITHUB_SECURITY.md): repository settings, secret audit and CI
- [Cloudflare and abuse protection](CLOUDFLARE_SECURITY.md)

## Analytics

- [Funnels and saved funnels](analytics/FUNNELS.md): how a funnel is counted, what a save stores, and the funnel assistant

## Design

| #   | Document                                                                                                                   |
| --- | -------------------------------------------------------------------------------------------------------------------------- |
| 01  | [System architecture](architecture/01-system-architecture.md)                                                              |
| 02  | [Repository structure](architecture/02-repository-structure.md)                                                            |
| 03  | [Database schema design](architecture/03-database-schema.md) and [target Prisma schema](architecture/schema.target.prisma) |
| 04  | [Domain boundaries and API contracts](architecture/04-domain-boundaries-and-api-contracts.md)                              |
| 05  | [Threat model and authorization](architecture/05-threat-model.md)                                                          |
| 06  | [Roblox and Claude integration capability matrix](architecture/06-integration-capability-matrix.md)                        |
| 07  | [Phased implementation plan and acceptance tests](architecture/07-implementation-plan.md)                                  |

Architecture decision records live in [adr/](adr/).
