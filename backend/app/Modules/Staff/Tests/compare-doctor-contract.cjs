const {isDeepStrictEqual} = require('node:util');

// Pinned Doctor entity / Hibernate SQL, not an application error-message formatter.
const columns = ['account_id', 'address', 'date_of_birth', 'experience', 'full_name', 'gender',
    'hire_date', 'identity_num', 'is_active', 'license_num', 'phone', 'qualification', 'specialization', 'specialty_id'];
const sql = {
    POST: `insert into doctor (${columns.join(',')},doctor_id) values (${columns.map(() => '?').join(',')},default)`,
    PUT: `update doctor set ${columns.map(c => c + '=?').join(',')} where doctor_id=?`,
};

function dataTooLong(request, java, php) {
    if (java.status !== 500 || php.status !== 500
        || java.contentType !== 'text/plain;charset=UTF-8' || php.contentType !== java.contentType
        || typeof java.body !== 'string' || typeof php.body !== 'string') return null;
    const allowedKeys = ['status', 'contentType', 'body', 'bodyBase64'];
    if ([java, php].some(r => Object.keys(r).some(k => !allowedKeys.includes(k)))) return null;
    // Raw bytes are retained and must agree with each UTF-8 diagnostic string.
    if ([java, php].some(r => r.bodyBase64 !== undefined
        && Buffer.from(r.body, 'utf8').toString('base64') !== r.bodyBase64)) return null;
    const method = request?.method;
    const url = request?.url;
    if (method === 'POST' ? url !== '{{baseUrl}}/api/doctors'
        : method !== 'PUT' || !/^\{\{baseUrl\}\}\/api\/doctors\/(?:me|\d+)$/.test(url || '')) return null;
    const oracle = java.body.match(/^An unexpected error occurred: could not execute statement \[ORA-12899: value too large for column "[^"\r\n]+"\."DOCTOR"\."FULL_NAME" \(actual: (\d+), maximum: (\d+)\)(?:\r?\n){2}https:\/\/docs\.oracle\.com\/error-help\/db\/ora-12899\/\] \[([^\r\n]+)\]$/);
    if (!oracle || oracle[3] !== sql[method]
        || php.body !== "An unexpected error occurred: Data too long for column 'full_name' at row 1") return null;
    let body;
    try { body = JSON.parse(request.body?.raw); } catch { return null; }
    // Only the FULL_NAME VARCHAR2(200) case verified on both live databases is allowlisted.
    const actual = Number(oracle[1]);
    const maximum = Number(oracle[2]);
    if (typeof body?.fullName !== 'string' || maximum !== 200 || actual <= maximum
        || Buffer.byteLength(body.fullName, 'utf8') !== actual) return null;
    return {rule: 'doctor-full-name-data-too-long-v1', status: 500, table: 'doctor', column: 'full_name',
        category: 'DATA_TOO_LONG', actual, maximum, operation: method};
}

function compareDoctorResponse(request, java, php) {
    if (!java || !php) return {match: 'different'};
    if (isDeepStrictEqual(java, php)) return {match: 'strict'};
    // JSON contract equality ignores member order and escaping; raw evidence stays intact.
    // Plain-text responses (including 401) still require identical captured bytes.
    if (java.contentType === 'application/json' && php.contentType === java.contentType) {
        const jsonContract = response => {
            const {bodyBase64, ...contract} = response;
            if (bodyBase64 !== undefined) {
                try {
                    const bytes = Buffer.from(bodyBase64, 'base64');
                    if (bytes.toString('base64') !== bodyBase64
                        || !isDeepStrictEqual(JSON.parse(bytes.toString('utf8')), response.body)) return null;
                } catch { return null; }
            }
            return contract;
        };
        const j = jsonContract(java), p = jsonContract(php);
        if (j && p && isDeepStrictEqual(j, p)) return {match: 'strict'};
    }
    const evidence = dataTooLong(request, java, php);
    return evidence ? {match: 'equivalent', evidence} : {match: 'different'};
}

module.exports = {compareDoctorResponse};
