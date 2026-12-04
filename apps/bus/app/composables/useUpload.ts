/**
 * A multipart POST with upload progress (incident photos and videos, up to 200 MB a file). $fetch cannot report
 * progress, so this uses XMLHttpRequest with the same API base, token and headers as useApi.
 * Resolves with the JSON body; rejects with { data: problem, status } like a failed $fetch, so toProblem() reads it.
 */
export function useUpload() {
    const config = useRuntimeConfig().public
    const token = useAuthToken()

    function post<T>(path: string, form: FormData, onProgress?: (percent: number) => void): Promise<T> {
        return new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequest()
            xhr.open('POST', `${String(config.apiBase).replace(/\/$/, '')}${path}`)
            xhr.setRequestHeader('Accept', 'application/json')
            xhr.setRequestHeader('Idempotency-Key', crypto.randomUUID())
            if (token.value) xhr.setRequestHeader('Authorization', `Bearer ${token.value}`)
            xhr.withCredentials = true
            xhr.upload.onprogress = (e) => {
                if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100))
            }
            xhr.onload = () => {
                let body: unknown = null
                try {
                    body = JSON.parse(xhr.responseText)
                } catch {
                    body = null
                }
                if (xhr.status >= 200 && xhr.status < 300) resolve(body as T)
                else if (xhr.status === 413) reject({ status: 413, data: { code: 'too_large', title: 'File too large', detail: 'The file is too large to upload (videos up to 200 MB).' } })
                else reject({ status: xhr.status, data: body })
            }
            xhr.onerror = () => reject({ status: 0, data: { code: 'network', title: 'Upload failed', detail: 'The upload did not reach the server. Check the connection and try again.' } })
            xhr.send(form)
        })
    }

    return { post }
}
