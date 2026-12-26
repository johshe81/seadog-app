namespace SeaDog.Server.Common;

// Private S3-compatible bucket (Railway). Never made public: files are only served through GetAttachment, which checks chat membership.
// ForcePathStyle is only for older Railway buckets; the bucket's Credentials tab says which style it uses.
public sealed class Storage
{
    public string ServiceUrl { get; set; } = "";
    public string Bucket { get; set; } = "";
    public string Region { get; set; } = "auto";
    public bool ForcePathStyle { get; set; }
    public string AccessKeyId { get; set; } = "";
    public string SecretAccessKey { get; set; } = "";
}
