use crate::Result;
use serde::Serialize;
use serde_json::Value;
use time::{format_description::well_known::Rfc3339, OffsetDateTime};

const DEFAULT_MODEL: &str = "mistral-small-latest";
pub(super) const UNAVAILABLE: &str =
    "This Mistral model is unavailable. Choose a model in AI integration.";

#[derive(Debug, Serialize)]
pub struct Model {
    pub(super) id: String,
    pub(super) vision: bool,
    pub(super) default: bool,
}

fn compatible(entry: &Value) -> bool {
    let capabilities = &entry["capabilities"];
    let retirement = entry["deprecation"]
        .as_str()
        .and_then(|date| OffsetDateTime::parse(date, &Rfc3339).ok());
    capabilities["completion_chat"] == true
        && capabilities["function_calling"] == true
        && entry["archived"] != true
        && entry["internal"] != true
        && retirement.is_none_or(|date| date > OffsetDateTime::now_utc())
}

pub(super) fn parse(response: &Value) -> Result<Vec<Model>> {
    let entries = response["data"]
        .as_array()
        .or_else(|| response.as_array())
        .ok_or("Could not load models")?;
    let mut models = Vec::new();
    let mut small = None;
    for entry in entries.iter().filter(|entry| compatible(entry)) {
        let Some(id) = entry["id"].as_str().filter(|id| !id.trim().is_empty()) else {
            continue;
        };
        let aliases = entry["aliases"].as_array();
        if id == DEFAULT_MODEL
            || (small.is_none()
                && aliases.is_some_and(|names| names.iter().any(|name| name == DEFAULT_MODEL)))
        {
            small = Some(id);
        }
        models.push(Model {
            id: id.to_owned(),
            vision: entry["capabilities"]["vision"] == true,
            default: false,
        });
    }
    if models.is_empty() {
        return Err("No Mistral models support chat and tools in this workspace.".into());
    }
    models.sort_by(|left, right| left.id.cmp(&right.id));
    models.dedup_by(|left, right| left.id == right.id);
    if let Some(model) = models
        .iter_mut()
        .find(|model| Some(model.id.as_str()) == small)
    {
        model.default = true;
    }
    Ok(models)
}

pub(super) fn select<'a>(models: &'a [Model], selected: &str) -> Result<&'a Model> {
    if selected.is_empty() {
        return models
            .iter()
            .find(|model| model.default)
            .ok_or_else(|| "Choose a Mistral model in AI integration.".into());
    }
    models
        .iter()
        .find(|model| model.id == selected)
        .ok_or_else(|| UNAVAILABLE.into())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn card(id: &str, vision: bool) -> Value {
        json!({"id":id,"capabilities":{"completion_chat":true,"function_calling":true,"vision":vision}})
    }

    #[test]
    fn only_available_chat_models_with_tools_are_listed_once() {
        let mut small = card("small-version", true);
        small["aliases"] = json!([DEFAULT_MODEL]);
        let mut entries = vec![
            small,
            card("custom", false),
            card("custom", false),
            card("", true),
        ];
        for field in ["completion_chat", "function_calling"] {
            let mut entry = card(field, true);
            entry["capabilities"][field] = json!(false);
            entries.push(entry);
        }
        for field in ["archived", "internal"] {
            let mut entry = card(field, true);
            entry[field] = json!(true);
            entries.push(entry);
        }
        let mut retired = card("retired", true);
        retired["deprecation"] = json!("2000-01-01T00:00:00Z");
        entries.push(retired);
        let models = parse(&json!({"data":entries})).unwrap();
        assert_eq!(models.len(), 2);
        assert_eq!(select(&models, "").unwrap().id, "small-version");
        assert!(!select(&models, "custom").unwrap().vision);
        assert_eq!(select(&models, "retired").unwrap_err(), UNAVAILABLE);
    }

    #[test]
    fn model_selection_requires_a_listed_default_or_explicit_choice() {
        let models = parse(&json!([card("large", true)])).unwrap();
        assert!(select(&models, "").is_err());
        assert!(select(&models, "large").is_ok());
        assert!(parse(&json!({"data":[]})).is_err());
        assert!(parse(&json!({"other":"private"})).is_err());
    }
}
