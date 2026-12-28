# Sample files

Made-up files from real programs, for the tests of Files' own check (`app/lib/file-check`). The password is `password`, or `Vq7-rimpled-Oboe-41zx` for the `strong` ones, which no scanner will guess.

| Files                                                             | Written by                                                                |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `valid.pdf`, `valid.xls`, `valid.xlsx`, `valid.doc`, `valid.docx` | LibreOffice 7.4                                                           |
| `protected.xls`, `protected.doc`                                  | LibreOffice 7.4, with its password to open                                |
| `protected.xlsx`, `protected.docx`                                | msoffcrypto-tool, from the valid ones                                     |
| The other PDFs                                                    | qpdf, from `valid.pdf`. `restricted.pdf` opens freely but limits printing |
| `valid.zip`, `protected.zip`                                      | Info-ZIP                                                                  |
| `protected-aes.zip`                                               | 7-Zip, with AES-256                                                       |
| `valid-mac.doc`, `valid-mac.docx`, `valid.jpg`, `valid.heic`      | macOS, by `textutil` and `sips`                                           |
| `strong.pdf`                                                      | pypdf, with AES-256                                                       |
| `strong.xlsx`, `strong.docx`                                      | msoffcrypto-tool                                                          |
| `strong.zip`, `strong-aes.zip`                                    | Info-ZIP, and pyzipper with AES-256                                       |
| `valid.png`                                                       | A script                                                                  |
