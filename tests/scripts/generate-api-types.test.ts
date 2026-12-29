import { describe, expect, it } from 'vitest'
import { renderTypeModule } from '../../scripts/generate-api-types'

const spec = {
  openapi: '3.1.0',
  info: { title: 'Test API', version: '1.0.0' },
  paths: {},
  components: {
    schemas: {
      MembershipType: {
        type: 'string',
        enum: ['Family', 'Youth'],
      },
      MembershipFamilyMember: {
        type: 'object',
        required: ['first_name', 'last_name', 'birthday'],
        properties: {
          first_name: { type: 'string' },
          last_name: { type: 'string' },
          birthday: { type: 'string' },
        },
      },
      MembershipApplication: {
        type: 'object',
        required: ['first_name', 'membership_type'],
        properties: {
          first_name: { type: 'string' },
          phone: { type: ['string', 'null'] },
          membership_type: { $ref: '#/components/schemas/MembershipType' },
          family_members: {
            type: ['array', 'null'],
            items: { $ref: '#/components/schemas/MembershipFamilyMember' },
          },
        },
      },
    },
  },
}

describe('renderTypeModule', () => {
  it('renders object schemas, enums, refs, required fields and nullable fields', () => {
    const output = renderTypeModule(spec)

    expect(output).toContain('Regeneration is manual')
    expect(output).toContain("export type MembershipType = 'Family' | 'Youth'")
    expect(output).toContain(
      [
        'export interface MembershipFamilyMember {',
        '  first_name: string',
        '  last_name: string',
        '  birthday: string',
        '}',
      ].join('\n'),
    )
    expect(output).toContain(
      [
        'export interface MembershipApplication {',
        '  first_name: string',
        '  phone?: string | null',
        '  membership_type: MembershipType',
        '  family_members?: MembershipFamilyMember[] | null',
        '}',
      ].join('\n'),
    )
  })

  it('renders oneOf nullable refs and array item unions', () => {
    const output = renderTypeModule({
      ...spec,
      components: {
        schemas: {
          EventId: { type: 'string' },
          PartialEvent: {
            type: 'object',
            properties: {
              id: { oneOf: [{ $ref: '#/components/schemas/EventId' }, { type: 'null' }] },
              values: { type: 'array', items: { type: 'string' } },
            },
          },
        },
      },
    })

    expect(output).toContain('  id?: EventId | null')
    expect(output).toContain('  values?: string[]')
  })

  it('fails clearly on an unsupported schema reference', () => {
    expect(() =>
      renderTypeModule({
        ...spec,
        components: {
          schemas: {
            Broken: { $ref: 'other.json#/components/schemas/Thing' },
          },
        },
      }),
    ).toThrow('Unsupported schema reference')
  })
})
