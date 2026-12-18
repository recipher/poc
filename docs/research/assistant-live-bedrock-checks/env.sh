# Looks the two application inference profiles up in the current account.
export HAIKU_ARN=$(aws bedrock list-inference-profiles --type-equals APPLICATION --region eu-west-2 --query "inferenceProfileSummaries[?inferenceProfileName=='poc-assistant-haiku'].inferenceProfileArn | [0]" --output text)
export SONNET_ARN=$(aws bedrock list-inference-profiles --type-equals APPLICATION --region eu-west-2 --query "inferenceProfileSummaries[?inferenceProfileName=='poc-assistant-sonnet'].inferenceProfileArn | [0]" --output text)
