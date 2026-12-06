/**
 * Booklet analysis types: what the in-browser module returns (VaccNav.Wasm AnalyzeBooklet / ConfirmBooklet /
 * BookletProducts) and accepts. Frozen from the API's OpenAPI document when the booklet endpoints moved into the
 * browser; keep in sync with src/VaccNav.Booklet (BookletResult.cs, BookletConfirmer.cs). Only `schemas` is used.
 */
export interface components {
    schemas: {
        Assessment: {
            v: string;
            coverage: components["schemas"]["Coverage"];
            label: string;
            group: string;
            reasons: components["schemas"]["Msg"][];
            calc: components["schemas"]["Msg"][];
            sources: components["schemas"]["SourceRef"][];
            /** Format: date */
            next: null | string;
            /** Format: date */
            latest: null | string;
            pharmacy: components["schemas"]["PharmacyDecision"];
            actionable: boolean;
            /** Format: int32 */
            doses: number | string;
            /** Format: date */
            last: null | string;
        };
        AssessRequest: {
            /** Format: int32 */
            age: number | string;
            canton: string;
            pregnant: null | boolean;
            immunodeficient: null | boolean;
            chronic: null | boolean;
            dtpPrimary: null | boolean;
            noRecord: boolean;
            entries: components["schemas"]["HistoryEntry"][];
            none: string[];
            /** Format: date */
            birthdate?: null | string;
            autoimmune?: null | boolean;
            situations?: null | string[];
        };
        AssessResponse: {
            /** Format: date */
            referenceDate: string;
            results: components["schemas"]["Assessment"][];
            questions: string[];
            stops: components["schemas"]["Msg"][];
            situations: components["schemas"]["SituationResult"][];
        };
        BirthdateReading: {
            /** Format: date */
            value: null | string;
            confidence: string;
            raw: null | string;
        };
        BookletEntry: {
            id: string;
            /** Format: int32 */
            page: number | string;
            /** Format: int32 */
            row: number | string;
            date: components["schemas"]["EntryDate"];
            product: null | string;
            productRaw: null | string;
            label: null | components["schemas"]["LabelTranscript"];
            antigens: string[];
            match: components["schemas"]["MatchKind"];
            source: components["schemas"]["EntrySource"];
            /** Format: int32 */
            doseNumber: null | number | string;
            /** Format: int32 */
            doseTotal: null | number | string;
            booster: boolean;
            provenance: components["schemas"]["Provenance"];
            confidence: components["schemas"]["EntryConfidence"];
            flags: string[];
            impact: components["schemas"]["Impact"];
            alternatives: components["schemas"]["EntryAlternative"][];
            suggestions: components["schemas"]["ProductSuggestion"][];
            crop: null | string;
        };
        BookletPage: {
            /** Format: int32 */
            page: number | string;
            /** Format: int32 */
            photo: number | string;
            side: string;
            header: null | string;
            /** Format: int32 */
            rows: number | string;
            status?: components["schemas"]["PageStatus"];
        };
        BookletReadEvent: {
            type: string;
            progress?: null | components["schemas"]["ReadProgress"];
            result?: null | components["schemas"]["BookletResult"];
            error?: null | string;
        };
        BookletResult: {
            birthdate: components["schemas"]["BirthdateReading"];
            pages: components["schemas"]["BookletPage"][];
            entries: components["schemas"]["BookletEntry"][];
            reviewQueue: string[];
            missingVaccines: string[];
            model: string;
            secondPass: boolean;
            warnings: string[];
            /** Format: int64 */
            elapsedMs: number | string;
        };
        BookletStatus: {
            running: boolean;
            model: string;
            fallbackModel: null | string;
            modelInstalled: boolean;
            secondPass: boolean;
        };
        CantonSource: {
            title: string;
            url: string;
            date: string;
            note: null | string;
            generalConditions: string;
            pharmaSuisse: string;
            differs: boolean;
        };
        ConfirmedEntry: {
            id: string;
            include: boolean;
            /** Format: date */
            date: null | string;
            precision: null | components["schemas"]["DatePrecision"];
            antigens: string[];
            product: null | string;
            /** Format: int32 */
            doseNumber: null | number | string;
            booster: boolean;
            provenance: components["schemas"]["Provenance"];
        };
        ConfirmProblem: {
            entryId: string;
            code: string;
        };
        ConfirmRequest: {
            /** Format: date */
            birthdate: null | string;
            entries: components["schemas"]["ConfirmedEntry"][];
        };
        ConfirmResult: {
            history: components["schemas"]["VaccinationHistory"];
            counter: components["schemas"]["CounterDose"][];
            problems: components["schemas"]["ConfirmProblem"][];
        };
        CounterDose: {
            vaccine: string;
            /** Format: date */
            date: string;
            precision: components["schemas"]["DatePrecision"];
            /** Format: int32 */
            doseNumber: null | number | string;
            entryId: string;
            serogroup?: null | string;
        };
        Coverage: {
            key: string;
            source?: null | components["schemas"]["SourceRef"];
        };
        DateCandidate: {
            /** Format: date */
            date: string;
            precision: components["schemas"]["DatePrecision"];
        };
        /** @enum {unknown} */
        DatePrecision: "Day" | "Month" | "Year" | null;
        EntryAlternative: {
            pass: string;
            date: components["schemas"]["EntryDate"];
            product: null | string;
            antigens: string[];
        };
        /** @enum {unknown} */
        EntryConfidence: "High" | "NeedsReview";
        EntryDate: {
            /** Format: date */
            value: null | string;
            precision: null | components["schemas"]["DatePrecision"];
            candidates: components["schemas"]["DateCandidate"][];
            raw: null | string;
        };
        /** @enum {unknown} */
        EntrySource: "Label" | "Handwriting";
        HistoryDose: {
            antigen: string;
            /** Format: date */
            date: string;
            precision: components["schemas"]["DatePrecision"];
            product: null | string;
            /** Format: int32 */
            doseNumber: null | number | string;
            booster: boolean;
            provenance: components["schemas"]["Provenance"];
            sourceEntryId: null | string;
        };
        HistoryEntry: {
            vaccine: string;
            /** Format: date */
            date: null | string;
            /** Format: int32 */
            dose?: null | number | string;
        };
        HttpValidationProblemDetails: {
            type?: null | string;
            title?: null | string;
            /** Format: int32 */
            status?: null | number | string;
            detail?: null | string;
            instance?: null | string;
            errors?: {
                [key: string]: string[];
            };
        };
        /** Format: binary */
        IFormFile: string;
        IFormFileCollection: components["schemas"]["IFormFile"][];
        /** @enum {unknown} */
        Impact: "None" | "NoImpact" | "ImpactsResult";
        LabelTranscript: {
            brand: null | string;
            subtitle: null | string;
            lot: null | string;
            exp: null | string;
        };
        /** @enum {unknown} */
        MatchKind: "Exact" | "Partial" | "Fuzzy" | "None";
        Msg: {
            key: string;
            params?: null | Record<string, never>;
        };
        /**
         * @default Read
         * @enum {unknown}
         */
        PageStatus: "Read" | "Unreadable" | "TimedOut";
        PharmacyDecision: {
            ok: null | boolean;
            msgs: components["schemas"]["Msg"][];
            sources: components["schemas"]["CantonSource"][];
        };
        ProblemDetails: {
            type?: null | string;
            title?: null | string;
            /** Format: int32 */
            status?: null | number | string;
            detail?: null | string;
            instance?: null | string;
        };
        ProductSuggestion: {
            product: string;
            antigens: string[];
        };
        /** @enum {unknown} */
        Provenance: "Original" | "Copied" | "PatientReported";
        ReadProgress: {
            /** Format: int32 */
            pages: number | string;
            /** Format: int32 */
            pagesRead: number | string;
            /** Format: int32 */
            rows: number | string;
            /** Format: int32 */
            rowsRead: number | string;
            /** @default false */
            modelLoading: boolean;
        };
        SituationResult: {
            id: string;
            ok: null | boolean;
            reasons: components["schemas"]["Msg"][];
            sources: components["schemas"]["SourceRef"][];
            canton: components["schemas"]["CantonSource"][];
        };
        SourceRef: {
            doc: string;
            title: string;
            version: string;
            url: null | string;
            /** Format: int32 */
            page: number | string;
            passage?: null | string;
        };
        VaccinationHistory: {
            /** Format: date */
            birthdate: null | string;
            doses: components["schemas"]["HistoryDose"][];
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
