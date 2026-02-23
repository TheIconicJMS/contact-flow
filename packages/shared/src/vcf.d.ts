declare module 'vcf' {
  class vCard {
    constructor();
    get(name: string): vCard.Property | vCard.Property[] | undefined;
    set(name: string, value: string | vCard.Property): this;
    parse(data: string): this;
    toString(): string;
    static parse(data: string): vCard[];
  }

  namespace vCard {
    class Property {
      valueOf(): string;
      toString(): string;
    }
  }

  export = vCard;
}
