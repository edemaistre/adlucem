export interface Place {
  name?: string;
  latitudeDeg: number;
  longitudeDeg: number;
  /** IANA time zone identifier. */
  timeZone: string;
}
