using System.Xml.Linq;
using Marten;
using Microsoft.AspNetCore.DataProtection.Repositories;

namespace SeaDog.Server.Common;

// Keeps Data Protection keys in Postgres so auth cookies survive redeploys (container disk is wiped).
// IXmlRepository is sync-only but Marten 9 is async-only, hence the blocking waits; the key ring is cached, so they run rarely.
// Keys are encrypted at rest only when DataProtection:Certificate is set (see Program.cs); otherwise DB read access means cookie forgery.
public sealed class MartenXmlRepository(IDocumentStore store) : IXmlRepository
{
    public IReadOnlyCollection<XElement> GetAllElements()
    {
        using var session = store.QuerySession();
        var keys = session.Query<DataProtectionKey>().ToListAsync().GetAwaiter().GetResult();
        return keys.Select(k => XElement.Parse(k.Xml)).ToList();
    }

    public void StoreElement(XElement element, string friendlyName)
    {
        using var session = store.LightweightSession();
        session.Store(new DataProtectionKey { Id = friendlyName, Xml = element.ToString(SaveOptions.DisableFormatting) });
        session.SaveChangesAsync().GetAwaiter().GetResult();    }
}

public sealed class DataProtectionKey
{
    public required string Id { get; set; }
    public required string Xml { get; set; }
}
